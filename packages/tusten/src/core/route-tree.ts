import { TustenError } from './errors'
import { compilePath, compileRoute, computePath } from './url'
import type { CompiledRoute, MiddlewareDef, ResolvedTustenConfig, RouteTree, TustenRoute } from '../types'

/**
 * Нормализует `route.layout` в массив спек.
 *
 * @param layout значение из маршрута.
 * @param routeId id маршрута (для ошибки).
 * @returns спеки root → leaf.
 * @throws {TustenError} если спека пустая.
 */
function normalizeLayout(layout: string | string[] | false, routeId: string): string[] {
    if (layout === false) return []
    const specs = typeof layout === 'string' ? [layout] : layout
    return specs.map((spec) => {
        if (typeof spec !== 'string' || spec.trim() === '') {
            throw new TustenError(`Route "${routeId}": layout spec must be a non-empty string`)
        }
        // `./` — лишний шум: пути задаются от `clientDir`.
        return spec.trim().replace(/^\.\//, '')
    })
}

/**
 * Проверяет, что наборы имён параметров совпадают.
 *
 * Порядок не важен: `matchRoute` возвращает объект, а не массив. Важны сами
 * имена — иначе `nav.params` и аргументы лоадеров зависели бы от входного URL.
 *
 * @param a первый набор.
 * @param b второй набор.
 * @returns `true`, если наборы равны.
 */
function sameParamSet(a: readonly string[], b: readonly string[]): boolean {
    if (a.length !== b.length) return false
    const set = new Set(a)
    return b.every((name) => set.has(name))
}

/**
 * Проверяет, что `route.navigation` переживёт `JSON.stringify`.
 *
 * `navigation` уезжает в `routesData` (Vite-плагин) через `JSON.stringify`:
 * функции и символы он молча выбросит, `Date` превратит в строку, а
 * `bigint`/циклы — уронят сборку. Тихая потеря данных хуже явной ошибки,
 * поэтому валидируем на построении дерева и показываем id маршрута.
 *
 * @param value проверяемое значение.
 * @param routeId id маршрута (для сообщения).
 * @param path путь внутри `navigation` (для сообщения).
 * @param seen объекты текущей ветки (защита от циклов).
 * @throws {TustenError} если значение не JSON-safe.
 */
function assertNavigationJsonSafe(value: unknown, routeId: string, path: string, seen: WeakSet<object>): void {
    if (value === null || value === undefined) return

    const type = typeof value
    if (type === 'string' || type === 'number' || type === 'boolean') return
    if (type !== 'object') {
        throw new TustenError(`Route "${routeId}": ${path} has type "${type}", which is not JSON-serializable`)
    }

    const object = value as object
    if (Array.isArray(object)) {
        if (seen.has(object)) {
            throw new TustenError(`Route "${routeId}": ${path} contains a circular reference`)
        }
        seen.add(object)
        object.forEach((item, index) => assertNavigationJsonSafe(item, routeId, `${path}[${index}]`, seen))
        seen.delete(object)
        return
    }

    if (object instanceof Date) {
        throw new TustenError(`Route "${routeId}": ${path} is a Date, which is not JSON-safe (use an ISO string)`)
    }

    const proto = Object.getPrototypeOf(object)
    if (proto !== Object.prototype && proto !== null) {
        throw new TustenError(
            `Route "${routeId}": ${path} is a class instance, which is not JSON-safe (use a plain object)`,
        )
    }

    if (seen.has(object)) {
        throw new TustenError(`Route "${routeId}": ${path} contains a circular reference`)
    }
    seen.add(object)
    for (const [key, item] of Object.entries(object)) {
        assertNavigationJsonSafe(item, routeId, `${path}.${key}`, seen)
    }
    seen.delete(object)
}

/**
 * Строит и валидирует дерево маршрутов из результата сканирования.
 *
 * Проверки:
 * - уникальность `id` глобально;
 * - `parentId` ссылается на существующий маршрут;
 * - нет циклов по `parentId`;
 * - ровно один `index: true` (глобально);
 * - нет коллизий между локальными фабриками и GlobalRegistry (A3).
 *
 * @param routeModules результат `scan().routeModules`.
 * @param loaderModules результат `scan().loaderModules` (для проверки A3).
 * @param _config нормализованный конфиг (оставлен для совместимости; layout'ы теперь в маршруте).
 * @returns `{ byId, paths, indexRouteId }`.
 */
export function buildRouteTree(
    routeModules: Array<{ file: string; routes: TustenRoute[] }>,
    loaderModules: Array<{ file: string; map: Record<string, unknown> }>,
    _config: ResolvedTustenConfig,
): RouteTree {
    // 1. Плоский список всех маршрутов + карта по id.
    const allRoutes: TustenRoute[] = []
    const byId = new Map<string, TustenRoute>()

    for (const { routes } of routeModules) {
        for (const route of routes) {
            if (byId.has(route.id)) {
                throw new TustenError(`Duplicate route id "${route.id}" (found in multiple router.ts files)`)
            }
            // JSON-safe проверяем здесь: id маршрута уже есть, а routesData ещё нет.
            if (route.navigation !== undefined && route.navigation !== null) {
                assertNavigationJsonSafe(route.navigation, route.id, 'navigation', new WeakSet())
            }
            byId.set(route.id, route)
            allRoutes.push(route)
        }
    }

    // 2. Проверка parentId.
    for (const route of allRoutes) {
        if (route.parentId && !byId.has(route.parentId)) {
            throw new TustenError(`Route "${route.id}" references unknown parentId "${route.parentId}"`)
        }
    }

    // 3. Проверка циклов: идём вверх по parentId и ловим повтор.
    for (const route of allRoutes) {
        const seen = new Set<string>([route.id])
        let cursor = route.parentId
        while (cursor) {
            if (seen.has(cursor)) {
                throw new TustenError(
                    `Cycle detected in route hierarchy starting at "${route.id}" (via parentId "${cursor}")`,
                )
            }
            seen.add(cursor)
            cursor = byId.get(cursor)?.parentId
        }
    }

    // 4. Ровно один index: true.
    const indexRoutes = allRoutes.filter((r) => r.index === true)
    if (indexRoutes.length > 1) {
        throw new TustenError(
            `Multiple index routes globally: ${indexRoutes.map((r) => r.id).join(', ')}. Only one is allowed.`,
        )
    }

    // 5. Удалённый `type`: не поддерживаем, но подсказываем про `layout`.
    for (const route of allRoutes) {
        const legacyType = (route as { type?: unknown }).type
        if (legacyType !== undefined) {
            console.warn(
                `[tusten] route "${route.id}": "type" is removed and ignored. ` +
                    `Declare layout in defineRoute(...): { layout: "Page/Layout:Main" }.`,
            )
        }
    }

    // 6. Коллизия имён между GlobalRegistry и локальными фабриками (A3).
    //    На этапе скана мы не вызываем getConfig (это runtime), поэтому здесь
    //    проверяем только loader-файлы между собой (дубликаты имён).
    const globalNames = new Map<string, string>()
    for (const { file, map } of loaderModules) {
        for (const name of Object.keys(map)) {
            const existing = globalNames.get(name)
            if (existing) {
                throw new TustenError(
                    `Global loader "${name}" is declared in both "${existing}" and "${file}" (A3: no collisions)`,
                )
            }
            globalNames.set(name, file)
        }
    }

    // 6.5. Наследование middleware по parentId.
    //      `middleware: []` у ребёнка — отключает наследование.
    //      После этого у КАЖДОГО маршрута `middleware` — массив (возможно пустой).
    //
    //      ВАЖНО: сначала делаем снимок ЛОКАЛЬНЫХ middleware каждого маршрута
    //      (`localMw`). Иначе при обходе в цикле `ancestor.middleware` будет уже
    //      наследованным (двойное наследование: leaf получит authMw дважды —
    //      от root и от mid, где mid уже унаследовал от root).
    const localMw = new Map<string, MiddlewareDef[] | undefined>()
    for (const route of allRoutes) {
        localMw.set(route.id, route.middleware ? [...route.middleware] : undefined)
    }

    for (const route of allRoutes) {
        const local = localMw.get(route.id)

        // Явный пустой массив — отключает наследование.
        if (local !== undefined && local.length === 0) {
            route.middleware = []
            continue
        }

        // Собираем цепочку предков root → parent (по `localMw`, не по мутированному).
        const stack: TustenRoute[] = []
        let cursor = route.parentId ? byId.get(route.parentId) : undefined
        while (cursor) {
            stack.unshift(cursor)
            cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
        }

        // Наследуем ЛОКАЛЬНЫЕ middleware предков + свои локальные.
        const inherited: MiddlewareDef[] = []
        for (const ancestor of stack) {
            const ancestorLocal = localMw.get(ancestor.id)
            if (ancestorLocal) inherited.push(...ancestorLocal)
        }
        if (local) inherited.push(...local)

        route.middleware = inherited
    }

    // 7. Пути + компиляция + валидация.
    const paths = new Map<string, string>()
    const compiled: CompiledRoute[] = []
    const seenPatterns = new Map<string, string>()
    const regexSeen = new Map<string, string>()
    const canonicalParams = new Map<string, string[]>()

    /**
     * Регистрирует паттерн и regex, проверяя коллизии.
     *
     * @param pattern человекочитаемый паттерн.
     * @param routeId id маршрута.
     * @param regexSource скомпилированный regex.
     * @param label уточнение для сообщения (алиас).
     * @throws {TustenError} при коллизии.
     */
    const registerPattern = (pattern: string, routeId: string, regexSource: string, label?: string): void => {
        const suffix = label ? ` (${label})` : ''
        const existingPattern = seenPatterns.get(pattern)
        if (existingPattern !== undefined) {
            throw new TustenError(
                `Duplicate URL pattern "${pattern}" for routes "${existingPattern}" and "${routeId}"${suffix}`,
            )
        }
        seenPatterns.set(pattern, routeId)

        const existingRegex = regexSeen.get(regexSource)
        if (existingRegex !== undefined) {
            throw new TustenError(
                `Ambiguous URL regex "${regexSource}" for routes "${existingRegex}" and "${routeId}"${suffix}`,
            )
        }
        regexSeen.set(regexSource, routeId)
    }

    for (const route of allRoutes) {
        if (route.path && route.slug) {
            throw new TustenError(`Route "${route.id}" cannot have both "path" and "slug" (mutually exclusive)`)
        }

        const pattern = computePath(route, byId)
        paths.set(route.id, pattern)

        let compiledPat: { regexSource: string; paramNames: string[] }
        try {
            compiledPat = compileRoute(route, byId)
        } catch (err) {
            throw new TustenError(`Invalid route "${route.id}": ${(err as Error).message}`)
        }

        canonicalParams.set(route.id, compiledPat.paramNames)
        registerPattern(pattern, route.id, compiledPat.regexSource)

        compiled.push({
            id: route.id,
            path: pattern,
            regexSource: compiledPat.regexSource,
            paramNames: compiledPat.paramNames,
        })
    }

    // 7.1. Алиасы компилируем после ВСЕХ канонических паттернов: канонический
    // URL всегда должен побеждать, даже если алиас объявлен раньше.
    for (const route of allRoutes) {
        if (route.aliases === undefined) continue
        if (!Array.isArray(route.aliases)) {
            throw new TustenError(`Route "${route.id}": "aliases" must be an array of strings`)
        }

        const canonical = canonicalParams.get(route.id) ?? []
        for (const alias of route.aliases) {
            if (typeof alias !== 'string' || !alias.startsWith('/')) {
                throw new TustenError(
                    `Route "${route.id}": alias must be an absolute path starting with "/": "${String(alias)}"`,
                )
            }

            let compiledAlias: { regexSource: string; paramNames: string[] }
            try {
                compiledAlias = compilePath(alias)
            } catch (err) {
                throw new TustenError(`Invalid alias "${alias}" for route "${route.id}": ${(err as Error).message}`)
            }

            if (!sameParamSet(canonical, compiledAlias.paramNames)) {
                throw new TustenError(
                    `Route "${route.id}": alias "${alias}" params (${compiledAlias.paramNames.join(', ') || 'none'}) ` +
                        `must match canonical params (${canonical.join(', ') || 'none'})`,
                )
            }

            registerPattern(alias, route.id, compiledAlias.regexSource, `alias "${alias}"`)
            compiled.push({
                id: route.id,
                path: alias,
                regexSource: compiledAlias.regexSource,
                paramNames: compiledAlias.paramNames,
            })
        }
    }

    // 7.2. Динамический маршрут, объявленный раньше статического и
    // перекрывающий его (`/blog/:slug` раньше `/blog/new`), — частая ловушка.
    // Не ошибка (менять порядок задним числом опасно), но громкий warning.
    const warnedShadows = new Set<string>()
    for (let i = 0; i < compiled.length; i++) {
        const dynamic = compiled[i]
        if (dynamic.paramNames.length === 0) continue

        const dynamicRegex = new RegExp(dynamic.regexSource)
        for (let j = i + 1; j < compiled.length; j++) {
            const staticRoute = compiled[j]
            if (staticRoute.paramNames.length > 0 || staticRoute.id === dynamic.id) continue
            if (!dynamicRegex.test(staticRoute.path)) continue

            const pair = `${dynamic.id} -> ${staticRoute.id}`
            if (warnedShadows.has(pair)) continue
            warnedShadows.add(pair)

            console.warn(
                `[tusten] route "${staticRoute.id}" (${staticRoute.path}) is shadowed by earlier ` +
                    `dynamic route "${dynamic.id}" (${dynamic.path}). Declare the static route first.`,
            )
        }
    }

    // 8. Цепочки layout-спек по parentId.
    //    `layout` не задан — наследуем цепочку родителя; строка/массив заменяет её;
    //    `false`/[] — явно без layout'ов. Одинаковые подряд спеки дедуплицируются.
    const layoutChains = new Map<string, string[]>()

    /**
     * Резолвит цепочку layout'ов маршрута (с мемоизацией).
     *
     * @param route маршрут.
     * @returns спеки layout'ов root → leaf.
     */
    const resolveLayoutChain = (route: TustenRoute): string[] => {
        const cached = layoutChains.get(route.id)
        if (cached) return cached

        let chain: string[]
        if (route.layout !== undefined) {
            chain = normalizeLayout(route.layout, route.id)
        } else {
            const parent = route.parentId ? byId.get(route.parentId) : undefined
            chain = parent ? [...resolveLayoutChain(parent)] : []
        }

        const deduped = chain.filter((spec, index) => index === 0 || spec !== chain[index - 1])
        layoutChains.set(route.id, deduped)
        return deduped
    }

    for (const route of allRoutes) {
        if (route.index === true && route.ssr === false) {
            throw new TustenError(
                `Route "${route.id}": "index: true" cannot have "ssr: false" ` + `(index page must be SSR)`,
            )
        }
        resolveLayoutChain(route)
    }

    return {
        byId,
        paths,
        indexRouteId: indexRoutes[0]?.id ?? null,
        compiled,
        layoutChains,
    }
}
