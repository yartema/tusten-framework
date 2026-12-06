import type { TustenClientRoute } from '../../types'

/** Режим сравнения активной ссылки. */
export type ActiveMatch = 'exact' | 'prefix'

/**
 * Проверяет, активна ли ссылка для текущего pathname.
 *
 * Сравнивается только path: query/hash в `href` игнорируются (у `<Link>` они
 * не участвуют в SPA-переходе как отдельное состояние). Внешние ссылки и
 * hash-якоря активными не бывают.
 *
 * @param currentPath текущий pathname.
 * @param href проверяемый href.
 * @param match `'exact'` — путь целиком, `'prefix'` — путь и все вложенные.
 * @returns `true`, если ссылка активна.
 */
export function isPathActive(currentPath: string, href: string, match: ActiveMatch = 'exact'): boolean {
    if (!href.startsWith('/') || href.startsWith('//')) return false

    const current = currentPath.replace(/\/+$/, '') || '/'
    const target = (href.split('#')[0].split('?')[0] || '/').replace(/\/+$/, '') || '/'

    // Корневая ссылка не должна подсвечиваться на всех страницах.
    if (match === 'exact' || target === '/') return current === target
    return current === target || current.startsWith(target + '/')
}

/**
 * Активна ли ссылка с учётом алиасов текущего маршрута.
 *
 * Если пользователь открыл `/o-nas` (алиас), ссылка на канонический `/about`
 * должна оставаться активной. Для динамических маршрутов сравнение по шаблону
 * `route.path` невозможно (`:slug`), поэтому там работает только `pathname` —
 * но `href()` и так генерирует актуальный URL.
 *
 * @param currentPath текущий pathname.
 * @param href проверяемый href.
 * @param match режим сравнения.
 * @param route конфиг текущего маршрута (может быть `null`).
 * @returns `true`, если ссылка активна.
 */
export function isRouteLinkActive(
    currentPath: string,
    href: string,
    match: ActiveMatch = 'exact',
    route?: Pick<TustenClientRoute, 'path' | 'aliases'> | null,
): boolean {
    if (isPathActive(currentPath, href, match)) return true
    if (!route || route.path.includes(':')) return false

    const onAlias = route.aliases?.some((alias) => isPathActive(currentPath, alias, match))
    return Boolean(onAlias && isPathActive(route.path, href, match))
}
