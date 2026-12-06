import type { CompiledRoute, TustenRoute } from '../types'

/**
 * Экранирует regex-спецсимволы в строке.
 *
 * @param s строка.
 * @returns экранированная строка.
 */
function escapeRegex(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Возвращает базовые id-сегменты (цепочка `parentId → id`, без `index`).
 *
 * @param route маршрут.
 * @param byId карта.
 * @returns сегменты в порядке root → leaf.
 */
function idSegments(route: TustenRoute, byId: Map<string, TustenRoute>): string[] {
    const segments: string[] = []
    let current: TustenRoute | undefined = route
    while (current) {
        if (!current.index) segments.unshift(current.id)
        current = current.parentId ? byId.get(current.parentId) : undefined
    }
    return segments
}

/**
 * Строит человекочитаемый URL-паттерн маршрута.
 *
 * - `path` — как есть.
 * - Иначе: `/<id-chain>[/<slug-сегменты>]`.
 *
 * Для regex-сегментов возвращает `:slug`, `:slug1`, ... (для отображения).
 *
 * @param route маршрут.
 * @param byId карта.
 * @returns паттерн.
 */
export function computePath(route: TustenRoute, byId: Map<string, TustenRoute>): string {
    if (route.path) return route.path

    const segments = idSegments(route, byId)

    if (route.slug) {
        let ri = 0
        for (const s of route.slug) {
            if (s.startsWith('/regex:')) {
                segments.push(ri === 0 ? ':slug' : `:slug${ri}`)
                ri++
            } else {
                segments.push(s)
            }
        }
    }

    return '/' + segments.join('/')
}

/**
 * Компилирует regex-паттерн из `path` (формат `:param`).
 *
 * @param pattern паттерн (`/blog/:slug`).
 * @returns `regexSource` и `paramNames`.
 * @throws {Error} при невалидном паттерне.
 */
export function compilePath(pattern: string): {
    regexSource: string
    paramNames: string[]
} {
    if (!pattern.startsWith('/')) {
        throw new Error(`Path must start with "/": "${pattern}"`)
    }
    const segments = pattern.split('/').filter(Boolean)
    const paramNames: string[] = []
    // Одинаковые имена в одной маске делают matchRoute неоднозначным:
    // без проверки последнее значение молча затирало бы предыдущее.
    const seen = new Set<string>()
    const parts = segments.map((seg) => {
        if (seg.startsWith(':')) {
            const name = seg.slice(1)
            if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
                throw new Error(`Invalid param name "${name}" in pattern "${pattern}"`)
            }
            if (seen.has(name)) {
                throw new Error(`Duplicate param "${name}" in pattern "${pattern}"`)
            }
            seen.add(name)
            paramNames.push(name)
            return '([^/]+)'
        }
        return escapeRegex(seg)
    })
    return { regexSource: '^/' + parts.join('/') + '$', paramNames }
}

/**
 * Компилирует маршрут в regex с учётом `path` / `slug`.
 *
 * - `path` → `compilePath(path)`.
 * - Иначе: `/<id-chain>` + slug-сегменты:
 *   - `:param` → `([^/]+)` + `paramNames.push(param)`;
 *   - `/regex:body` → `(body)` + `paramNames.push('slug'| 'slug1'|...)`;
 *   - `literal` → экранированный литерал.
 *
 * @param route маршрут.
 * @param byId карта.
 * @returns `regexSource` и `paramNames`.
 * @throws {Error} при невалидном slug-сегменте.
 */
export function compileRoute(
    route: TustenRoute,
    byId: Map<string, TustenRoute>,
): { regexSource: string; paramNames: string[] } {
    if (route.path) return compilePath(route.path)

    const parts: string[] = []
    const paramNames: string[] = []
    const seen = new Set<string>()

    for (const seg of idSegments(route, byId)) {
        parts.push(escapeRegex(seg))
    }

    if (route.slug) {
        let ri = 0
        for (const s of route.slug) {
            if (s.startsWith('/regex:')) {
                const body = s.slice('/regex:'.length)
                if (!body) {
                    throw new Error(`Empty regex in slug for route "${route.id}": "${s}"`)
                }
                const name = ri === 0 ? 'slug' : `slug${ri}`
                if (seen.has(name)) {
                    throw new Error(`Duplicate param "${name}" in slug for route "${route.id}"`)
                }
                seen.add(name)
                parts.push(`(${body})`)
                paramNames.push(name)
                ri++
            } else if (s.startsWith(':')) {
                const name = s.slice(1)
                if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
                    throw new Error(`Invalid param name "${name}" in slug for route "${route.id}"`)
                }
                if (seen.has(name)) {
                    throw new Error(`Duplicate param "${name}" in slug for route "${route.id}"`)
                }
                seen.add(name)
                parts.push('([^/]+)')
                paramNames.push(name)
            } else {
                parts.push(escapeRegex(s))
            }
        }
    }

    return { regexSource: '^/' + parts.join('/') + '$', paramNames }
}

/**
 * Безопасно декодирует URL-сегмент.
 *
 * `decodeURIComponent` бросает `URIError` на битом percent-encoding. Для
 * маршрутизации это не ошибка сервера: такой URL просто не матчится (404),
 * а не роняет SSR/навигацию.
 *
 * @param value сырой сегмент из regex.
 * @returns декодированное значение или `null`.
 */
function safeDecode(value: string): string | null {
    try {
        return decodeURIComponent(value)
    } catch {
        return null
    }
}

/**
 * Находит маршрут по URL.
 *
 * @param url путь.
 * @param compiled скомпилированные паттерны.
 * @returns `{ routeId, params }` или `null`.
 */
export function matchRoute(
    url: string,
    compiled: CompiledRoute[],
): { routeId: string; params: Record<string, string> } | null {
    for (const r of compiled) {
        const m = new RegExp(r.regexSource).exec(url)
        if (!m) continue

        const params: Record<string, string> = {}
        let valid = true
        for (let i = 0; i < r.paramNames.length; i++) {
            const decoded = safeDecode(m[i + 1])
            if (decoded === null) {
                // Битая кодировка не должна выбирать «полу-маршрут»: пробуем
                // следующий паттерн, а если их нет — вернём null (404).
                valid = false
                break
            }
            params[r.paramNames[i]] = decoded
        }
        if (valid) return { routeId: r.id, params }
    }
    return null
}
