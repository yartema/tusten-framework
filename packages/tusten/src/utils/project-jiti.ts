import { existsSync } from 'node:fs'
import path from 'node:path'
import { createJiti, type Jiti, type JitiOptions } from 'jiti'
import { resolveRealPath } from './fs'

/**
 * Проверяет, что `file` находится внутри `dir` (или совпадает с ним).
 *
 * Сравнение имён каталогов строкой ломается на Windows/macOS: ФС
 * регистронезависима, а `tmpdir()` может вернуть короткое имя (`AV-BAR~1`).
 * Поэтому оба пути перед вызовом приводятся к realpath.
 *
 * @param dir каталог.
 * @param file файл или каталог.
 * @returns `true`, если `file` внутри `dir`.
 */
function isSameOrInside(dir: string, file: string): boolean {
    const rel = path.relative(dir, file)
    return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))
}

/**
 * Ищет ближайший `tsconfig.json` вверх от `fromDir`, не выходя за `projectDir`.
 *
 * Side-импорты (`client/` и `server/` от собственного корня) требуют, чтобы
 * jiti брал `baseUrl`/`paths` из конфига своей стороны, а не из корневого:
 * корневой конфиг описывает только `tusten.config.ts` и не должен влиять на
 * резолв пользовательских модулей.
 *
 * @param projectDir корень проекта.
 * @param fromDir каталог, с которого начинается поиск.
 * @returns абсолютный путь до `tsconfig.json` или `null`, если конфига нет.
 */
function findTsconfig(projectDir: string, fromDir: string): string | null {
    const root = resolveRealPath(path.resolve(projectDir))
    let dir = resolveRealPath(path.resolve(fromDir))

    // Старое поведение: файл вне корня проекта резолвится без tsconfig.
    if (!isSameOrInside(root, dir)) return null

    for (;;) {
        const candidate = path.join(dir, 'tsconfig.json')
        if (existsSync(candidate)) return candidate
        if (dir === root) return null

        const parent = path.dirname(dir)
        if (parent === dir) return null
        dir = parent
    }
}

/**
 * Создаёт jiti с `compilerOptions` из `tsconfig` (если он найден).
 *
 * @param tsconfig абсолютный путь до `tsconfig.json` или `null`.
 * @param options дополнительные опции; переопределяют дефолты.
 * @returns инстанс jiti.
 */
function createJitiWithTsconfig(tsconfig: string | null, options: JitiOptions): Jiti {
    return createJiti(import.meta.url, {
        interopDefault: true,
        ...(tsconfig ? { tsconfigPaths: tsconfig } : {}),
        ...options,
    })
}

/**
 * jiti для пользовательского кода проекта.
 *
 * Всегда использует только `<projectDir>/tsconfig.json` (или ничего, если
 * файла нет). Это конфиг самого проекта: `tusten.config.ts` лежит в корне и
 * не относится ни к клиентской, ни к серверной стороне.
 *
 * @param projectDir корень проекта (где лежит `tsconfig.json`).
 * @param options дополнительные опции; переопределяют дефолты.
 * @returns инстанс jiti.
 */
export function createProjectJiti(projectDir: string, options: JitiOptions = {}): Jiti {
    const tsconfig = path.join(projectDir, 'tsconfig.json')
    return createJitiWithTsconfig(existsSync(tsconfig) ? tsconfig : null, options)
}

/**
 * jiti для одной стороны проекта (`client/` или `server/`).
 *
 * Ищет ближайший `tsconfig.json` вверх от `sideDir` (не выходя за
 * `projectDir`). Если side-конфига нет — используется корневой, то есть
 * поведение старых проектов не меняется.
 *
 * @param projectDir корень проекта.
 * @param sideDir абсолютный путь до каталога стороны.
 * @param options дополнительные опции; переопределяют дефолты.
 * @returns инстанс jiti.
 */
export function createSideJiti(projectDir: string, sideDir: string, options: JitiOptions = {}): Jiti {
    return createJitiWithTsconfig(findTsconfig(projectDir, sideDir), options)
}

/**
 * jiti для конкретного файла: конфиг выбирается по его фактическому пути.
 *
 * Нужен для модулей, которые фреймворк грузит по абсолютному пути —
 * middleware (`side: 'both'` может лежать в любой стороне), handlers,
 * meta-файлы, plugins. Для них одного общего инстанса недостаточно.
 *
 * @param projectDir корень проекта.
 * @param file абсолютный путь до загружаемого файла.
 * @param options дополнительные опции; переопределяют дефолты.
 * @returns инстанс jiti.
 */
export function createJitiForFile(projectDir: string, file: string, options: JitiOptions = {}): Jiti {
    return createJitiWithTsconfig(findTsconfig(projectDir, path.dirname(file)), options)
}
