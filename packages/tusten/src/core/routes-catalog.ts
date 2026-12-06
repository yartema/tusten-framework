import { TustenError } from './errors'
import type { TustenClientRoute } from '../types'

/**
 * Значение path-параметра для `href()`.
 *
 * Допустимы строки и числа: они кодируются через `encodeURIComponent`.
 */
export type RouteHrefParams = Record<string, string | number>

/**
 * Значение query-параметра для `href()`.
 *
 * `undefined` и `null` пропускаются (как в `nav.setQuery`: отсутствие значения
 * означает «не добавлять»).
 */
export type RouteHrefQuery = Record<string, string | number | boolean | null | undefined>

/**
 * Ключ `globalThis`, под которым живёт каталог маршрутов.
 *
 * Как и каталог навигации, используем `globalThis`, а не модульную переменную:
 * инстансов `@tusten/core` несколько (SSR-бандл, client bundle, jiti), и
 * модульное состояние между ними разъедется.
 */
const ROUTES_KEY = '__rootRoutes'

/** Тип `globalThis` со слотом каталога маршрутов. */
type RoutesGlobal = typeof globalThis & {
    [ROUTES_KEY]?: readonly TustenClientRoute[]
}

/**
 * Слот каталога в `globalThis`.
 *
 * @returns `globalThis` с известным ключом.
 */
function routesSlot(): RoutesGlobal {
    return globalThis as RoutesGlobal
}

/**
 * Строит URL по id маршрута и параметрам.
 *
 * Чистая функция без состояния: подходит для тестов, `sitemap.xml` и серверного
 * кода, где есть собственный массив маршрутов.
 *
 * Шаблон берётся из `route.path` — той же проекции, что видит клиент. Для
 * regex-slug'ов `computePath` уже отдаёт `:slug` / `:slug1`, поэтому имена
 * совпадают с `matchRoute`.
 *
 * @param routes клиентские записи маршрутов.
 * @param id id маршрута.
 * @param params значения path-параметров.
 * @param query query-параметры (добавляются после `?`).
 * @returns абсолютный внутренний URL.
 * @throws {TustenError} если маршрут не найден, параметр отсутствует/лишний или
 * пустой.
 */
export function buildHref(
    routes: readonly Pick<TustenClientRoute, 'id' | 'path'>[],
    id: string,
    params: RouteHrefParams = {},
    query: RouteHrefQuery = {},
): string {
    const route = routes.find((item) => item.id === id)
    if (!route) {
        throw new TustenError(`href(): route "${id}" not found`)
    }

    const used = new Set<string>()
    const segments = route.path
        .split('/')
        .filter(Boolean)
        .map((segment) => {
            if (!segment.startsWith(':')) return segment

            const name = segment.slice(1)
            const value = params[name]
            if (value === undefined || value === null) {
                throw new TustenError(`href("${id}"): missing required param "${name}" for path "${route.path}"`)
            }
            const text = String(value)
            if (text === '') {
                throw new TustenError(`href("${id}"): param "${name}" must not be empty`)
            }

            used.add(name)
            return encodeURIComponent(text)
        })

    for (const name of Object.keys(params)) {
        if (!used.has(name)) {
            const available = route.path
                .split('/')
                .filter((segment) => segment.startsWith(':'))
                .map((segment) => segment.slice(1))
            const hint = available.length > 0 ? available.join(', ') : 'none'
            throw new TustenError(`href("${id}"): unknown param "${name}" for path "${route.path}" (expected: ${hint})`)
        }
    }

    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null) continue
        search.set(key, String(value))
    }

    const path = '/' + segments.join('/')
    const searchString = search.toString()
    return searchString ? `${path}?${searchString}` : path
}

/**
 * Строит URL по id маршрута из засеянного каталога.
 *
 * ```ts
 * href('user', { id: 42 })                     // '/users/42'
 * href('blog', { slug: 'hello' })              // '/blog/hello'
 * href('doc', { guid: 'c065' }, { print: '1' }) // '/doc/c065?print=1'
 * ```
 *
 * @param id id маршрута.
 * @param params значения path-параметров.
 * @param query query-параметры.
 * @returns абсолютный внутренний URL.
 * @throws {TustenError} если каталог ещё не засеян или параметры неверны.
 */
export function href(id: string, params: RouteHrefParams = {}, query: RouteHrefQuery = {}): string {
    const routes = routesSlot()[ROUTES_KEY]
    if (!routes || routes.length === 0) {
        throw new TustenError(
            'href(): routes catalog is not seeded yet — call it inside a component or handler, not at module top level',
        )
    }
    return buildHref(routes, id, params, query)
}

/**
 * Возвращает засеянный каталог маршрутов.
 *
 * Нужен инструментам и тестам; прикладному коду обычно достаточно `href()`.
 *
 * @returns замороженный массив маршрутов (пустой, пока каталог не засеян).
 */
export function getRoutes(): readonly TustenClientRoute[] {
    return routesSlot()[ROUTES_KEY] ?? []
}

/**
 * Засеивает каталог маршрутов.
 *
 * Для entry points (`client-entry`, `create-server`) и тестов; в прикладном
 * коде не используется.
 *
 * @internal
 * @param routes клиентские записи маршрутов.
 */
export function setRoutesCatalog(routes: readonly TustenClientRoute[]): void {
    routesSlot()[ROUTES_KEY] = Object.freeze(routes.slice())
}
