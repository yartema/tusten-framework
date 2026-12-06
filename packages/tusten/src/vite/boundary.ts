import path from 'node:path'
import { TustenError } from '../core/errors'
import { resolveRealPath } from '../utils/fs'

/** Настройки проверки границы `client/` → `server/`. */
export interface BoundaryOptions {
    /** Корень проекта (Vite root). */
    projectDir: string
    /** Абсолютный путь до клиентского каталога. */
    clientDir: string
    /** Абсолютный путь до серверного каталога. */
    serverDir: string
}

/**
 * Проверяет, что `file` находится внутри `dir` (сам каталог не считается).
 *
 * `path.relative` вместо сравнения строк: на Windows регистр не важен, а
 * короткие имена (`AV-BAR~1`) не совпадают с длинными. Оба пути перед
 * вызовом приводятся к realpath.
 *
 * @param dir каталог.
 * @param file проверяемый путь.
 * @returns `true`, если `file` строго внутри `dir`.
 */
function isInside(dir: string, file: string): boolean {
    const rel = path.relative(dir, file)
    return rel !== '' && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

/**
 * Отрезает query/hash от id модуля.
 *
 * Vite передаёт в `resolveId` id вида `../server/x?raw`. Для проверки границы
 * важен только файловый путь.
 *
 * @param id id модуля.
 * @returns id без `?` и `#`.
 */
function stripQuery(id: string): string {
    const query = id.search(/[?#]/)
    return query === -1 ? id : id.slice(0, query)
}

/**
 * Приводит абсолютный путь к виду `client/HomePage/View.tsx` для сообщений.
 *
 * @param projectDir корень проекта.
 * @param abs абсолютный путь.
 * @returns путь относительно корня проекта с `/`.
 */
function toProjectPath(projectDir: string, abs: string): string {
    const root = resolveRealPath(path.resolve(projectDir))
    return path.relative(root, abs).replace(/\\/g, '/')
}

/**
 * Бросает `TustenError`, если клиентский модуль импортирует серверный.
 *
 * Проверяются только относительные (`./`, `../`) и корневые (`/server/...`)
 * пути. Bare-импорты (`users/s`) резолвит tsconfig стороны: клиентский
 * конфиг не знает про `server/`, поэтому такой импорт упадёт сам.
 *
 * Гард работает в dev, `buildClient`, `buildServer` (SSR-бандл содержит
 * клиентские модули) и в `vite.ssrLoadModule`. Обратное направление
 * (`server → client`) отсекает `tsc` через `rootDir` side-конфига.
 *
 * @param source импортируемый id (как пришёл в `resolveId`).
 * @param importer id импортирующего модуля.
 * @param options пути сторон проекта.
 * @throws {TustenError} если цель импорта лежит внутри `serverDir`.
 */
export function assertClientBoundary(source: string, importer: string | undefined, options: BoundaryOptions): void {
    // Виртуальные модули и служебные id Vite не имеют файлового пути.
    if (!importer || importer.startsWith('\0') || importer.startsWith('virtual:')) return

    const importerFile = resolveRealPath(stripQuery(importer))
    const clientDir = resolveRealPath(path.resolve(options.clientDir))
    if (!isInside(clientDir, importerFile)) return

    const spec = stripQuery(source)
    // Bare-импорты (`react`, `shared/app`, `users/s`) резолвит tsconfig.
    if (!spec.startsWith('.') && !spec.startsWith('/')) return

    // `/server/x` в импорте — путь от корня проекта (Vite root), а не от корня
    // диска. На Windows `path.resolve(projectDir, '/server/x')` ушёл бы на
    // `C:\server\x`, поэтому ведущий слэш отрезаем.
    const target = spec.startsWith('/')
        ? path.resolve(options.projectDir, spec.replace(/^\/+/, ''))
        : path.resolve(path.dirname(importerFile), spec)

    const serverDir = resolveRealPath(path.resolve(options.serverDir))
    if (!isInside(serverDir, resolveRealPath(target))) return

    throw new TustenError(
        `client module "${toProjectPath(options.projectDir, importerFile)}" imports server module ` +
            `"${toProjectPath(options.projectDir, target)}".\n` +
            'The client bundle must not contain server code: move values shared by both sides to "shared/", ' +
            'or call the server via JSON-RPC (Service.call).',
    )
}
