import path from 'node:path'
import { existsSync, promises as fs } from 'node:fs'
import { TustenError } from '../core/errors'
import { resolveRealPath, walkFiles } from './fs'

/** Опции проверки границы `server/` → `client/`. */
export interface SideBoundaryOptions {
    /** Корень проекта. */
    projectDir: string
    /** Абсолютный путь до клиентского каталога. */
    clientDir: string
    /** Абсолютный путь до серверного каталога. */
    serverDir: string
}

/** Файлы, в которых ищем импорты (тот же набор, что грузит jiti). */
const CODE_FILE_RE = /\.(?:[cm]?[jt]sx?)$/

/**
 * Статические `import` / `export ... from` с именованными/дефолтными
 * биндингами: `import x from`, `import { a } from`, `import * as ns from`,
 * `export type { X } from`. Ограниченный набор символов между ключевым словом
 * и `from` не даёт зацепить `export const x = …` и соседние выражения.
 */
const NAMED_IMPORT_RE =
    /\b(?:import|export)\s+(?:type\s+)?(?:[A-Za-z_$][\w$]*\s*(?:,\s*\{[^}]*\})?\s*|\*\s*(?:as\s+[A-Za-z_$][\w$]*\s*)?|\{[^}]*\}\s*)from\s*(['"])([^'"]+)\1/g

/** Побочный импорт: `import './styles.css'`. */
const SIDE_EFFECT_IMPORT_RE = /\bimport\s*(['"])([^'"]+)\1/g

/** Динамический `import('...')`. */
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g

/** CommonJS `require('...')` — пользовательский серверный код бывает и таким. */
const REQUIRE_RE = /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g

/**
 * Проверяет, что `file` находится строго внутри `dir`.
 *
 * @param dir каталог.
 * @param file проверяемый путь.
 * @returns `true`, если `file` внутри `dir`.
 */
function isInside(dir: string, file: string): boolean {
    const rel = path.relative(dir, file)
    return rel !== '' && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

/**
 * Проверяет, что проект использует side-tsconfig.
 *
 * Старые проекты без `client/tsconfig.json` и `server/tsconfig.json` не должны
 * ломаться: они не переходили на импорты от корня стороны, и проверка границы
 * для них не запускается.
 *
 * @param options пути сторон.
 * @returns `true`, если есть хотя бы один side-конфиг.
 */
function hasSideTsconfig(options: SideBoundaryOptions): boolean {
    return (
        existsSync(path.join(options.clientDir, 'tsconfig.json')) ||
        existsSync(path.join(options.serverDir, 'tsconfig.json'))
    )
}

/**
 * Убирает комментарии, сохраняя содержимое строк.
 *
 * Иначе закомментированный `import '../client/x'` считался бы нарушением.
 *
 * @param source исходник.
 * @returns исходник без строчных и блочных комментариев.
 */
function stripComments(source: string): string {
    let out = ''
    let i = 0

    while (i < source.length) {
        const ch = source[i]

        if (ch === "'" || ch === '"' || ch === '`') {
            const quote = ch
            out += ch
            i++
            while (i < source.length) {
                const current = source[i]
                out += current
                if (current === '\\') {
                    i++
                    if (i < source.length) out += source[i]
                    i++
                    continue
                }
                if (current === quote) {
                    i++
                    break
                }
                i++
            }
            continue
        }

        if (ch === '/' && source[i + 1] === '/') {
            while (i < source.length && source[i] !== '\n') i++
            continue
        }

        if (ch === '/' && source[i + 1] === '*') {
            i += 2
            while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++
            i += 2
            continue
        }

        out += ch
        i++
    }

    return out
}

/**
 * Собирает все статические и динамические спецификаторы импорта.
 *
 * @param source исходник модуля.
 * @returns спецификаторы (с дублями — они отфильтруются при проверке).
 */
function collectImportSpecs(source: string): string[] {
    const code = stripComments(source)
    const specs: string[] = []

    for (const re of [NAMED_IMPORT_RE, SIDE_EFFECT_IMPORT_RE, DYNAMIC_IMPORT_RE, REQUIRE_RE]) {
        re.lastIndex = 0
        let match: RegExpExecArray | null
        while ((match = re.exec(code)) !== null) {
            specs.push(match[2])
        }
    }

    return specs
}

/**
 * Проверяет, что серверные модули не импортируют клиентские.
 *
 * `tsc` больше не режет относительные импорты через `rootDir`: `shared/`
 * может содержать обычные `.ts`-файлы, а `rootDir` с ними несовместим
 * (`TS6059`). Поэтому границу `server → client` проверяет сам фреймворк при
 * старте dev/build/start — только для проектов с side-tsconfig.
 *
 * Bare-импорты (`client/...`) проверять не нужно: `baseUrl` серверного
 * tsconfig смотрит только на `server/`, поэтому такой импорт не резолвится.
 *
 * @param options пути сторон.
 * @throws {TustenError} если серверный модуль импортирует клиентский.
 */
export async function assertServerBoundary(options: SideBoundaryOptions): Promise<void> {
    if (!hasSideTsconfig(options)) return
    if (!existsSync(options.serverDir)) return

    const clientDir = resolveRealPath(path.resolve(options.clientDir))
    const projectRoot = resolveRealPath(path.resolve(options.projectDir))
    const violations: string[] = []

    await walkFiles(options.serverDir, async (file) => {
        if (!CODE_FILE_RE.test(file)) return

        const source = await fs.readFile(file, 'utf8')
        for (const spec of collectImportSpecs(source)) {
            if (!spec.startsWith('.')) continue

            const target = path.resolve(path.dirname(file), spec)
            // Цель может не существовать (импорт без расширения). Канонизируем
            // родителя: `walkFiles` отдаёт путь от исходного `serverDir`, а он
            // на Windows может быть коротким (`AV-BAR~1`), тогда как `clientDir`
            // уже приведён к realpath.
            const resolvedTarget = path.join(resolveRealPath(path.dirname(target)), path.basename(target))
            if (!isInside(clientDir, resolvedTarget)) continue

            const relFile = path.relative(projectRoot, resolveRealPath(file)).replace(/\\/g, '/')
            const relTarget = path.relative(projectRoot, resolvedTarget).replace(/\\/g, '/')
            violations.push(`${relFile} → ${relTarget}`)
        }
    })

    if (violations.length === 0) return

    throw new TustenError(
        'server modules import client modules:\n' +
            violations.map((line) => `  - ${line}`).join('\n') +
            '\nThe server side must not import client code: move values and types shared by both sides to "shared/".',
    )
}
