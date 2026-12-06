import path from 'node:path'
import type {
    TustenConfig,
    TustenGlobalLoaders,
    ResolvedTustenConfig,
    TustenCompressConfig,
    TustenCompressEncoding,
    ResolvedCompressOptions,
    TustenI18nConfig,
    TustenRootConfig,
    TustenRootElementConfig,
    ResolvedRootConfig,
    ResolvedRootElement,
    TustenDocumentConfig,
    ResolvedDocumentConfig,
    TustenImagesConfig,
    ResolvedImagesConfig,
    TustenImageOutputFormat,
    TustenSpaShellConfig,
    ResolvedSpaShellConfig,
} from '../types'
import { TustenError } from './errors'
import { fileExists } from '../utils/fs'
import { createProjectJiti } from '../utils/project-jiti'
import { isValidCookieName, isValidLocale, LOCALE_COOKIE } from './locale'
import { DEFAULT_IMAGE_FORMATS, DEFAULT_IMAGE_QUALITY, DEFAULT_IMAGE_WIDTHS } from './images'

/** Дефолтный каталог статики (рядом с `client` и `server`). */
export const DEFAULT_PUBLIC_DIR = 'public'

/** Дефолтный порог сжатия: мелкие ответы дешевле отдать как есть. */
export const DEFAULT_COMPRESS_THRESHOLD = 1024

/** Кодировки, которые поддерживает сервер по умолчанию (по приоритету). */
export const DEFAULT_COMPRESS_ENCODINGS: TustenCompressEncoding[] = ['br', 'gzip']

/**
 * Нормализует `publicDir`.
 *
 * `undefined` — дефолт `public`; `false` — каталог отключён. Путь трактуется
 * относительно корня проекта (как и остальные каталоги в конфиге).
 *
 * @param raw значение `publicDir`.
 * @returns путь без ведущего `./` или `null`.
 * @throws {TustenError} если задана пустая строка или не строка/`false`.
 */
export function normalizePublicDir(raw: unknown): string | null {
    if (raw === false) return null
    if (raw === undefined || raw === null) return DEFAULT_PUBLIC_DIR
    if (typeof raw !== 'string') {
        throw new TustenError(`publicDir must be a string or false, got ${typeof raw}`)
    }
    const value = raw.trim().replace(/^\.\//, '')
    if (!value) {
        throw new TustenError('publicDir must be a non-empty path or false')
    }
    return value
}

/**
 * Нормализует секцию `server.compress`.
 *
 * Отсутствие секции — сжатие включено с дефолтами (фича opt-out).
 *
 * @param raw значение `server.compress`.
 * @returns нормализованные настройки или `null` (сжатие выключено).
 * @throws {TustenError} при некорректном пороге или кодировках.
 */
export function normalizeCompress(raw: false | TustenCompressConfig | undefined): ResolvedCompressOptions | null {
    if (raw === false) return null
    if (raw !== undefined && (typeof raw !== 'object' || raw === null || Array.isArray(raw))) {
        throw new TustenError('server.compress must be false or an object')
    }

    const threshold = raw?.threshold ?? DEFAULT_COMPRESS_THRESHOLD
    if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0) {
        throw new TustenError(`server.compress.threshold must be a non-negative number, got ${String(threshold)}`)
    }

    const encodings = raw?.encodings ?? DEFAULT_COMPRESS_ENCODINGS
    if (!Array.isArray(encodings) || encodings.length === 0) {
        throw new TustenError('server.compress.encodings must be a non-empty array')
    }
    for (const encoding of encodings) {
        if (encoding !== 'br' && encoding !== 'gzip') {
            throw new TustenError(`server.compress.encodings contains unsupported encoding "${String(encoding)}"`)
        }
    }

    const ssr = raw?.ssr ?? true
    if (typeof ssr !== 'boolean') {
        throw new TustenError(`server.compress.ssr must be a boolean, got ${typeof ssr}`)
    }

    // Дубликаты не влияют на выбор кодировки, но создают лишние ветки в negotiate.
    return { threshold, encodings: [...new Set(encodings)], ssr }
}

/**
 * Нормализует секцию `client.images`.
 *
 * Отсутствие секции и `false` — оптимизация выключена (`null`). Объект
 * включает генерацию вариантов; ширины сортируются и дедуплицируются, чтобы
 * порядок в конфиге не влиял на `srcset`.
 *
 * @param raw значение `client.images`.
 * @returns нормализованные настройки или `null`.
 * @throws {TustenError} при некорректных ширинах, форматах или качестве.
 */
export function normalizeImages(raw: false | TustenImagesConfig | undefined): ResolvedImagesConfig | null {
    if (raw === undefined || raw === false) return null
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        throw new TustenError('client.images must be false or an object')
    }

    const widths = raw.widths ?? [...DEFAULT_IMAGE_WIDTHS]
    if (!Array.isArray(widths) || widths.length === 0) {
        throw new TustenError('client.images.widths must be a non-empty array')
    }
    for (const width of widths) {
        if (typeof width !== 'number' || !Number.isInteger(width) || width <= 0 || width > 10000) {
            throw new TustenError(`client.images.widths contains an invalid width: ${String(width)}`)
        }
    }

    const formats = raw.formats ?? [...DEFAULT_IMAGE_FORMATS]
    if (!Array.isArray(formats) || formats.length === 0) {
        throw new TustenError('client.images.formats must be a non-empty array')
    }
    for (const format of formats) {
        if (format !== 'avif' && format !== 'webp') {
            throw new TustenError(`client.images.formats contains an unsupported format: ${String(format)}`)
        }
    }

    const quality = raw.quality ?? DEFAULT_IMAGE_QUALITY
    if (typeof quality !== 'number' || !Number.isInteger(quality) || quality < 1 || quality > 100) {
        throw new TustenError(`client.images.quality must be an integer between 1 and 100, got ${String(quality)}`)
    }

    const uniqueWidths = [...new Set(widths)].sort((a, b) => a - b)
    const uniqueFormats = [...new Set(formats)] as TustenImageOutputFormat[]
    return { widths: uniqueWidths, formats: uniqueFormats, quality }
}

/**
 * Нормализует секцию `client.spaShell`.
 *
 * Отсутствие секции — встроенный skeleton. Строка `'skeleton'` / `'empty'`
 * задаёт режим, объект добавляет кастомный компонент. Путь компонента
 * валидируется как непустая строка: относительность к `clientDir` проверяет
 * загрузчик модулей.
 *
 * @param raw значение `client.spaShell`.
 * @returns нормализованный режим и спека компонента.
 * @throws {TustenError} при неизвестном режиме или некорректной спеке.
 */
export function normalizeSpaShell(raw: TustenSpaShellConfig | undefined): ResolvedSpaShellConfig {
    if (raw === undefined) return { mode: 'skeleton', component: null }
    if (typeof raw === 'string') {
        const value = raw.trim()
        if (value === 'skeleton' || value === 'empty') return { mode: value, component: null }
        if (!value) {
            throw new TustenError('client.spaShell must be a non-empty string or an object')
        }
        // Любая другая строка — короткая форма `{ component }`.
        return { mode: 'skeleton', component: value }
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        throw new TustenError('client.spaShell must be "skeleton", "empty", a component spec or an object')
    }

    const mode = raw.mode ?? 'skeleton'
    if (mode !== 'skeleton' && mode !== 'empty') {
        throw new TustenError(`client.spaShell.mode must be "skeleton" or "empty", got "${String(mode)}"`)
    }

    let component: string | null = null
    if (raw.component !== undefined && raw.component !== null) {
        if (typeof raw.component !== 'string' || raw.component.trim() === '') {
            throw new TustenError('client.spaShell.component must be a non-empty "<file>:<export>" spec')
        }
        component = raw.component.trim()
    }

    return { mode, component }
}

/**
 * Нормализует имя cookie с выбранным языком.
 *
 * `undefined` / `null` — дефолт `LOCALE_COOKIE`. Строка обрезается по краям:
 * случайные пробелы в конфиге не должны ломать запись `document.cookie`.
 *
 * @param key значение `i18n.key`.
 * @returns валидное имя cookie.
 * @throws {TustenError} если `key` задан, но не является валидным именем cookie.
 */
function normalizeI18nKey(key: unknown): string {
    if (key === undefined || key === null) return LOCALE_COOKIE

    const value = typeof key === 'string' ? key.trim() : key
    if (!isValidCookieName(value)) {
        throw new TustenError(
            `i18n.key must be a valid cookie name (RFC 6265 token, e.g. "lang"), got "${String(key)}"`,
        )
    }
    return value
}

/**
 * Нормализует секцию `i18n`. Отсутствие секции — не ошибка, а выключенная фича.
 *
 * @param raw сырой объект из `tusten.config.ts`.
 * @returns нормализованные настройки или `null`.
 * @throws {TustenError} если `locales` пуст, содержит некорректный формат,
 *   `defaultLocale` не входит в `locales` или `key` не является валидным именем cookie.
 */
export function normalizeI18n(raw: TustenI18nConfig | undefined): TustenI18nConfig | null {
    if (raw === undefined) return null

    const { defaultLocale, locales } = raw
    if (!Array.isArray(locales) || locales.length === 0) {
        throw new TustenError('i18n.locales must be a non-empty array of locale codes')
    }
    for (const locale of locales) {
        if (!isValidLocale(locale)) {
            throw new TustenError(
                `i18n.locales contains invalid locale "${String(locale)}" (expected e.g. "en", "pt-BR")`,
            )
        }
    }
    if (!locales.includes(defaultLocale)) {
        throw new TustenError(
            `i18n.defaultLocale "${defaultLocale}" must be one of i18n.locales [${locales.join(', ')}]`,
        )
    }

    // Дубликаты не несут смысла и могли бы породить двойные записи в реестре словарей.
    return { defaultLocale, locales: [...new Set(locales)], key: normalizeI18nKey(raw.key) }
}

/**
 * Убирает необязательный `./` у путей относительно `clientDir`.
 *
 * В конфиге пути задаются от клиентского каталога (`App:Root`,
 * `layouts/Main.tsx`), поэтому `./` — лишний шум. Оставляем поддержку
 * старого вида, чтобы существующие конфиги не ломались.
 *
 * @param value путь из конфига.
 * @returns путь без ведущего `./`.
 */
function normalizeClientRelativePath(value: string): string {
    return value.replace(/^\.\//, '')
}

/**
 * Нормализует `client.globalLoaders`.
 *
 * `'auto'` — скан `clientDir`; массив — явный список loader-модулей. Спеки
 * задаются как `configLoader` маршрута: от `clientDir`, без расширения
 * (`Page/Page`, `Page/factories`) и без `<export>`. Пути приводятся к виду без
 * `./` и с `/` (даже на Windows). Абсолютные пути и `..` запрещены — список
 * читается от `clientDir`, как `client.css`.
 *
 * Пустой массив запрещён осознанно: «нет глобальных фабрик» описывается
 * отсутствием loader-модулей, а не пустым списком, который легко принять за
 * опечатку.
 *
 * @param raw значение из `tusten.config.ts`.
 * @returns `'auto'` или нормализованный список спек.
 * @throws {TustenError} если значение не `'auto'` и не массив валидных спек.
 */
function normalizeGlobalLoaders(raw: unknown): TustenGlobalLoaders {
    if (raw === undefined || raw === null) return 'auto'
    if (raw === 'auto') return 'auto'
    if (!Array.isArray(raw)) {
        throw new TustenError('client.globalLoaders must be "auto" or an array of loader module paths')
    }

    const normalized: string[] = []
    for (const entry of raw) {
        if (typeof entry !== 'string' || entry.trim() === '') {
            throw new TustenError(
                `client.globalLoaders contains invalid entry "${String(entry)}": expected a non-empty string`,
            )
        }

        const value = normalizeClientRelativePath(entry.trim()).replace(/\\/g, '/')
        // Список считается от `clientDir`: выход за его пределы — почти наверняка ошибка.
        if (path.isAbsolute(value) || /^[a-zA-Z]:\//.test(value) || value.split('/').includes('..')) {
            throw new TustenError(
                `client.globalLoaders entry "${entry}" must be relative to clientDir and stay inside it`,
            )
        }
        // Loader — это карта целиком (default-export), поэтому `<file>:<export>` здесь неуместен.
        if (value.includes(':')) {
            throw new TustenError(`client.globalLoaders entry "${entry}" must be a module path without ":export"`)
        }

        if (!normalized.includes(value)) normalized.push(value)
    }

    if (normalized.length === 0) {
        throw new TustenError(
            'client.globalLoaders must not be an empty array: use "auto" or remove the field to scan clientDir',
        )
    }
    return normalized
}

/** Теги, которые нельзя использовать как контейнер приложения. */
const FORBIDDEN_ROOT_TAGS = new Set(['html', 'head', 'body', 'script', 'style', 'title', 'meta', 'link', 'base'])

/** Имя HTML-атрибута. */
const ATTRIBUTE_NAME_RE = /^[a-zA-Z_:][a-zA-Z0-9_:.-]*$/

/** Атрибуты контейнера, которые задаются отдельными полями. */
const RESERVED_CONTAINER_ATTRIBUTES: ReadonlySet<string> = new Set(['id', 'data-tusten-root'])

/**
 * Нормализует статичные HTML-атрибуты из конфига.
 *
 * `false`/`null`/`undefined` пропускаются (удобно выключать атрибут без
 * редактирования объекта), `on*` запрещены: это HTML, а не обработчики.
 *
 * @param raw сырые атрибуты.
 * @param configPath путь в конфиге — попадает в текст ошибки.
 * @param reserved имена, которые нельзя задавать этим путём.
 * @returns атрибуты, отсортированные по имени для детерминированного HTML.
 * @throws {TustenError} если атрибуты не объект, имя невалидно или значение не примитив.
 */
function normalizeAttributes(
    raw: Record<string, string | number | boolean> | undefined,
    configPath: string,
    reserved: ReadonlySet<string> = new Set(),
): Record<string, string | number | boolean> {
    if (raw !== undefined && (typeof raw !== 'object' || raw === null || Array.isArray(raw))) {
        throw new TustenError(`${configPath} must be an object`)
    }

    const attributes: Record<string, string | number | boolean> = {}
    for (const [name, value] of Object.entries(raw ?? {})) {
        if (reserved.has(name)) {
            throw new TustenError(`${configPath}: "${name}" is reserved`)
        }
        if (!ATTRIBUTE_NAME_RE.test(name)) {
            throw new TustenError(`${configPath}: invalid attribute name "${name}"`)
        }
        // Обработчики событий в статичном HTML — источник XSS, а не «атрибут».
        if (/^on/i.test(name)) {
            throw new TustenError(`${configPath}: event handler "${name}" is not allowed`)
        }
        if (value === undefined || value === null || value === false) continue
        if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
            throw new TustenError(`${configPath}["${name}"] must be string, number or boolean`)
        }
        attributes[name] = value
    }

    // Детерминированный HTML: одинаковый порядок атрибутов между запросами.
    return Object.fromEntries(Object.entries(attributes).sort(([a], [b]) => a.localeCompare(b)))
}

/**
 * Нормализует настройки контейнера приложения.
 *
 * Контейнер — обычный DOM-элемент, в который `hydrateRoot`/`createRoot`
 * монтирует React. Менять можно тег, id и атрибуты; `data-tusten-root`
 * зарезервирован — по нему клиент находит контейнер, если id отключён.
 *
 * @param raw сырые настройки `client.root.container`.
 * @returns нормализованный контейнер.
 * @throws {TustenError} при недопустимом теге, id или имени/значении атрибута.
 */
function normalizeRootElement(raw: TustenRootElementConfig | undefined): ResolvedRootElement {
    const tag = (raw?.tag ?? 'div').trim().toLowerCase()
    if (!/^[a-z][a-z0-9-]*$/.test(tag) || FORBIDDEN_ROOT_TAGS.has(tag)) {
        throw new TustenError(
            `client.root.container.tag must be a regular/custom HTML tag (e.g. "div", "main", "app-root"), got "${String(raw?.tag)}"`,
        )
    }

    const rawId = raw?.id
    const id = rawId === false ? null : (rawId ?? 'root').trim() || null
    if (id !== null && /[\s"'<>]/.test(id)) {
        throw new TustenError(`client.root.container.id contains invalid characters: "${id}"`)
    }

    const attributes = normalizeAttributes(
        raw?.attributes,
        'client.root.container.attributes',
        RESERVED_CONTAINER_ATTRIBUTES,
    )
    return { tag, id, attributes }
}

/**
 * Нормализует статичные атрибуты `<html>` и `<body>`.
 *
 * @param raw значение `client.document`.
 * @returns нормализованные атрибуты (пустые объекты, если секция не задана).
 * @throws {TustenError} при некорректных атрибутах.
 */
function normalizeDocument(raw: TustenDocumentConfig | undefined): ResolvedDocumentConfig {
    if (raw !== undefined && (typeof raw !== 'object' || raw === null || Array.isArray(raw))) {
        throw new TustenError('client.document must be an object')
    }

    return {
        html: normalizeAttributes(raw?.html, 'client.document.html'),
        body: normalizeAttributes(raw?.body, 'client.document.body'),
    }
}

/**
 * Нормализует корень приложения: root controller и DOM-контейнер.
 *
 * Поддерживается короткая форма `root: 'Page/Controller:Root'`; объектная форма
 * позволяет отдельно настроить контейнер.
 *
 * @param raw значение `client.root`.
 * @returns нормализованный root.
 * @throws {TustenError} при некорректном контейнере.
 */
function normalizeRoot(raw: string | TustenRootConfig | undefined): ResolvedRootConfig {
    const short = typeof raw === 'string' ? raw : undefined
    const object = typeof raw === 'object' && raw !== null ? raw : undefined
    const component = short
        ? normalizeClientRelativePath(short)
        : object?.component
          ? normalizeClientRelativePath(object.component)
          : null
    const container = normalizeRootElement(object?.container)
    return { component, container }
}

/**
 * Загружает `tusten.config.ts` из указанного каталога.
 *
 * Использует `jiti` для поддержки TypeScript без предварительной сборки.
 *
 * @param projectDir корень проекта (где лежит `tusten.config.ts`).
 * @returns нормализованный конфиг с дефолтами.
 * @throws {TustenError} если конфиг не найден или не экспортирует объект.
 */
export async function loadConfig(projectDir: string): Promise<ResolvedTustenConfig> {
    const configPath = path.join(projectDir, 'tusten.config.ts')
    const altPath = path.join(projectDir, 'tusten.config.js')

    // Ищем .ts, потом .js.
    const target = (await fileExists(configPath)) ? configPath : (await fileExists(altPath)) ? altPath : null

    if (!target) {
        throw new TustenError(`Config not found: expected "tusten.config.ts" or "tusten.config.js" in ${projectDir}`)
    }

    // jiti грузит TS/ESM и возвращает default export.
    const jiti = createProjectJiti(projectDir, { jsx: true })

    // jiti с `export default null` может упасть внутри (Cannot read 'then').
    // Ловим и превращаем в понятную ошибку.
    let moduleNs: Record<string, unknown> | null | undefined
    try {
        moduleNs = (await jiti.import(target)) as Record<string, unknown> | null | undefined
    } catch {
        moduleNs = undefined
    }

    // `interopDefault: true` на модуле без единого экспорта возвращает
    // `{ default: {} }` — без этой проверки конфиг молча игнорируется
    // (пропадают css, root, i18n и vite-плагины, например Tailwind).
    if (!moduleNs || Object.keys(moduleNs).length === 0) {
        throw new TustenError(`Config at ${target} must export a default object`)
    }

    const mod = moduleNs.default as TustenConfig | undefined
    if (!mod || typeof mod !== 'object' || Array.isArray(mod)) {
        throw new TustenError(`Config at ${target} must export a default object`)
    }

    // Нормализуем дефолты — единая точка, где заданы значения по умолчанию.
    const rpcConfig = mod.server?.rpc

    // Удалённые настройки: не поддерживаем, но подсказываем, куда переехали.
    const legacyClient = mod.client as { layouts?: unknown; rootElement?: unknown } | undefined
    if (legacyClient?.layouts !== undefined) {
        console.warn(
            '[tusten] client.layouts is removed and ignored. ' +
                'Declare layout in defineRoute(...): { layout: "Page/Layout:Main" }.',
        )
    }
    if (legacyClient?.rootElement !== undefined) {
        console.warn('[tusten] client.rootElement is removed and ignored. ' + 'Use client.root.container instead.')
    }

    return {
        ssr: mod.ssr ?? true,
        publicDir: normalizePublicDir(mod.publicDir),
        client: {
            clientDir: mod.client?.clientDir ?? 'client',
            globalLoaders: normalizeGlobalLoaders(mod.client?.globalLoaders),
            css: mod.client?.css ?? [],
            root: normalizeRoot(mod.client?.root),
            document: normalizeDocument(mod.client?.document),
            head: mod.client?.head,
            images: normalizeImages(mod.client?.images),
            spaShell: normalizeSpaShell(mod.client?.spaShell),
            components: {
                error: mod.client?.components?.error ?? null,
                loading: mod.client?.components?.loading ?? null,
                notFound: mod.client?.components?.notFound ?? null,
            },
        },
        server: {
            serverDir: mod.server?.serverDir ?? 'server',
            port: mod.server?.port ?? 3000,
            host: mod.server?.host ?? 'localhost',
            routes: mod.server?.routes ?? null,
            plugins: mod.server?.plugins ?? null,
            rpc:
                rpcConfig === false
                    ? {
                          enabled: false,
                          url: '/service',
                          extendContext: undefined,
                      }
                    : {
                          enabled: rpcConfig?.enabled ?? true,
                          url: rpcConfig?.url ?? '/service',
                          extendContext: rpcConfig?.extendContext,
                      },
            compress: normalizeCompress(mod.server?.compress),
        },
        middleware: mod.middleware ?? [],
        vite: mod.vite ?? {},
        build: { outDir: mod.build?.outDir ?? 'dist' },
        runtimeConfig: { public: mod.runtimeConfig?.public ?? {} },
        fastify: mod.fastify ?? {},
        i18n: normalizeI18n(mod.i18n),
    }
}
