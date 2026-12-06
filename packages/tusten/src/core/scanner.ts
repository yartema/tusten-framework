import path from 'node:path'
import { existsSync, promises as fs, readdirSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import type { Jiti } from 'jiti'
import type { FactoryMap, TustenRoute, ScanResult, I18nRegistry, TustenI18nConfig, TustenGlobalLoaders } from '../types'
import { TustenError } from './errors'
import { fileExists, resolveRealPath, walkFiles } from '../utils/fs'
import { createSideJiti } from '../utils/project-jiti'

/** Опции сканирования клиентского каталога. */
export interface ScanOptions {
    /**
     * Откуда брать глобальные фабрики.
     *
     * `'auto'` (по умолчанию) — рекурсивный скан `clientDir` по `*.loader.ts`.
     * Массив — только перечисленные модули (спеки от `clientDir`, как
     * `configLoader`: `Page/Page`, `Page/factories`, расширение опционально);
     * скан выключен, поэтому посторонние `*.loader.ts` не исполняются.
     */
    globalLoaders?: TustenGlobalLoaders
}

/**
 * Расширения, которые пробуются у спеки без расширения (порядок важен).
 *
 * Сначала обычный модуль — так же, как `configLoader` в `defineRoute`; затем
 * `.loader.*` — чтобы `'Page/Page'` находил привычный `Page/Page.loader.ts`.
 */
const LOADER_EXTENSIONS = ['.ts', '.js', '.tsx', '.jsx', '.mts', '.cts', '.mjs', '.cjs', '.loader.ts', '.loader.js']

/** Расширение файла в спеке (`Page/Page.ts`, `Page/Page.mjs`, ...). */
const FILE_EXTENSION_RE = /\.(?:[cm]?[jt]sx?)$/

/**
 * Резолвит спеку loader'а в абсолютный путь.
 *
 * Спека задаётся от `clientDir` и выглядит как `configLoader` маршрута:
 * `Page/Page`, `Page/Page.loader`, `Page/factories`. Расширение можно указать
 * явно — тогда оно используется как есть.
 *
 * @param clientDir абсолютный путь до `clientDir`.
 * @param spec спека из `client.globalLoaders`.
 * @returns абсолютный путь до существующего файла.
 * @throws {TustenError} если ни один кандидат не найден.
 */
async function resolveGlobalLoaderFile(clientDir: string, spec: string): Promise<string> {
    const candidates = FILE_EXTENSION_RE.test(spec) ? [spec] : LOADER_EXTENSIONS.map((ext) => spec + ext)

    for (const candidate of candidates) {
        const file = path.resolve(clientDir, candidate)
        if (await fileExists(file)) return file
    }

    throw new TustenError(
        `client.globalLoaders: cannot resolve loader "${spec}" in "${clientDir}" (tried ${candidates.join(', ')})`,
    )
}

/**
 * Импортирует loader-файл и валидирует карту глобальных фабрик.
 *
 * @param jiti загрузчик пользовательского кода проекта.
 * @param file абсолютный путь до модуля с `defineGlobalLoader`.
 * @returns карта `имя → FactoryDef`.
 * @throws {TustenError} если default-export не карта или фабрика без `dataFactoryName`.
 */
async function loadLoaderModule(jiti: Jiti, file: string): Promise<FactoryMap> {
    const mod = (await jiti.import(file)) as Record<string, unknown>
    const rawMap = mod.default
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
        throw new TustenError(`Loader file "${file}" must default-export a factory map (defineGlobalLoader({...}))`)
    }

    const map = rawMap as FactoryMap
    // Валидация: каждая фабрика должна иметь `dataFactoryName: string`.
    for (const [name, def] of Object.entries(map)) {
        if (
            !def ||
            typeof def !== 'object' ||
            typeof (def as { dataFactoryName?: unknown }).dataFactoryName !== 'string'
        ) {
            throw new TustenError(`Loader "${name}" in "${file}" must have "dataFactoryName: string"`)
        }
    }
    return map
}

/**
 * Сканнер клиентского каталога.
 *
 * 1. Ищет `router.ts` на первом уровне подкаталогов `clientDir` и
 *    вызывает из него `defineRoute()`.
 * 2. Собирает карты глобальных загрузчиков: рекурсивно по `*.loader.ts`
 *    (`globalLoaders: 'auto'`) или только из явного списка спек
 *    (как `configLoader` маршрута: `Page/Page`, `Page/factories`).
 *
 * @param clientDir абсолютный путь до `clientDir`.
 * @param projectDir корень проекта (для `baseUrl`/`paths` из side-tsconfig); по умолчанию — родитель `clientDir`.
 * @param options опции сканирования; по умолчанию `globalLoaders: 'auto'`.
 * @returns результат сканирования с модулями и их содержимым.
 * @throws {TustenError} если `router.ts`/loader-файл невалиден или файл из списка не найден.
 */
export async function scan(clientDir: string, projectDir?: string, options: ScanOptions = {}): Promise<ScanResult> {
    // jiti обрабатывает .ts в рантайме без отдельной сборки.
    const jiti = createSideJiti(projectDir ?? path.dirname(clientDir), clientDir, { jsx: true })

    const routeModules: ScanResult['routeModules'] = []
    const loaderModules: ScanResult['loaderModules'] = []

    // --- Шаг 1: router.ts на первом уровне подкаталогов clientDir ---
    let topLevelEntries: import('node:fs').Dirent[]
    try {
        topLevelEntries = await fs.readdir(clientDir, { withFileTypes: true })
    } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
            // Несуществующий clientDir — это пустой проект, не ошибка.
            return { routeModules: [], loaderModules: [] }
        }
        throw new TustenError(`Failed to read clientDir "${clientDir}": ${(err as Error).message}`)
    }

    for (const entry of topLevelEntries) {
        if (!entry.isDirectory()) continue
        // Пропускаем node_modules, .cache, .git — не пользовательский код.
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
        const routerPath = path.join(clientDir, entry.name, 'router.ts')

        if (!(await fileExists(routerPath))) continue

        const mod = (await jiti.import(routerPath)) as Record<string, unknown>
        const routes = mod.default
        if (!Array.isArray(routes)) {
            throw new TustenError(`router.ts at "${routerPath}" must default-export an array (use defineRoute([...]))`)
        }
        // Проверяем, что элементы похожи на TustenRoute — минимум обязательных полей.
        for (const [i, route] of routes.entries()) {
            if (!route || typeof route !== 'object' || typeof (route as TustenRoute).id !== 'string') {
                throw new TustenError(`Invalid route at index ${i} in "${routerPath}": missing "id"`)
            }
        }
        routeModules.push({ file: routerPath, routes: routes as TustenRoute[] })
    }

    // --- Шаг 2: глобальные фабрики ---
    const globalLoaders = options.globalLoaders ?? 'auto'

    if (globalLoaders === 'auto') {
        // Рекурсивно: загрузчик может лежать рядом с любым модулем, не только со страницей.
        await walkFiles(clientDir, async (file) => {
            if (!file.endsWith('.loader.ts') && !file.endsWith('.loader.js')) return
            loaderModules.push({ file, map: await loadLoaderModule(jiti, file) })
        })
    } else {
        // Строгий режим: только перечисленные модули, скан выключен.
        for (const spec of globalLoaders) {
            const file = await resolveGlobalLoaderFile(clientDir, spec)
            loaderModules.push({ file, map: await loadLoaderModule(jiti, file) })
        }
    }

    return { routeModules, loaderModules }
}

/**
 * Сканирует словари i18n: для каждого модуля верхнего уровня в `clientDir`
 * ищет `lang/<locale>/<locale>.json` для каждой locale из конфига.
 *
 * Синхронный намеренно: вызывается из фабрики Vite-плагина, где `await` недоступен.
 * Не использует jiti — словарь это JSON, его не нужно исполнять.
 *
 * Отсутствующие словари пропускаются без ошибки: `rk` тогда вернёт исходный ключ.
 *
 * @param clientDir абсолютный путь до `clientDir`.
 * @param i18n нормализованная настройка i18n; `null` — фича выключена.
 * @returns реестр `модуль → locale → абсолютный путь`. Модули без словарей не попадают.
 * @throws {TustenError} если `clientDir` существует, но не читается.
 */
export function scanI18n(clientDir: string, i18n: TustenI18nConfig | null): I18nRegistry {
    const registry: I18nRegistry = {}
    if (!i18n) return registry

    let entries: Dirent[]
    try {
        entries = readdirSync(clientDir, { withFileTypes: true })
    } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return registry
        throw new TustenError(`Failed to read clientDir "${clientDir}": ${(err as Error).message}`)
    }

    for (const entry of entries) {
        if (!entry.isDirectory()) continue
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue

        const dicts: Record<string, string> = {}
        for (const locale of i18n.locales) {
            const dictPath = path.join(clientDir, entry.name, 'lang', locale, `${locale}.json`)
            // realpath: путь попадает в watcher и в сравнение при HMR, а на Windows регистр не гарантирован.
            if (existsSync(dictPath)) dicts[locale] = resolveRealPath(dictPath)
        }
        if (Object.keys(dicts).length > 0) registry[entry.name] = dicts
    }

    return registry
}
