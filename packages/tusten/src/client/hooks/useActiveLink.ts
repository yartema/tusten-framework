import { isRouteLinkActive, type ActiveMatch } from '../navigation/active'
import { useNavigation } from './useNavigation'

/** Опции `useActiveLink()`. */
export interface UseActiveLinkOptions {
    /**
     * `'exact'` — путь целиком, `'prefix'` — путь и вложенные.
     *
     * @default 'exact'
     */
    match?: ActiveMatch
}

/**
 * Активна ли ссылка для текущего маршрута.
 *
 * Для меню и вкладок: избавляет от ручного `nav.pathname.startsWith(...)`.
 *
 * @param href проверяемый href.
 * @param options режим сравнения.
 * @returns `true`, если ссылка активна.
 */
export function useActiveLink(href: string, options: UseActiveLinkOptions = {}): boolean {
    const nav = useNavigation()
    return isRouteLinkActive(nav.pathname, href, options.match, nav.route)
}
