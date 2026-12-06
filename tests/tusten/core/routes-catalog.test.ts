import { afterEach, describe, expect, it } from 'vitest'
import { buildHref, getRoutes, href, setRoutesCatalog } from '../../../packages/tusten/src/core/routes-catalog'
import type { TustenClientRoute } from '../../../packages/tusten/src/types'

/**
 * Минимальная клиентская запись маршрута.
 *
 * @param id id.
 * @param path паттерн.
 * @returns запись.
 */
function route(id: string, path: string): TustenClientRoute {
    return {
        id,
        path,
        title: id,
        description: null,
        parentIds: [],
        meta: {},
        metaConfig: null,
        contentConfig: { workspaceConfig: { template: 'x:y' } },
        middleware: [],
        layoutChain: [],
    }
}

const routes = [
    route('home', '/'),
    route('user', '/users/:id'),
    route('blog', '/blog/:slug'),
    route('doc', '/doc/:guid'),
    route('complex', '/catalog/:slug/:slug1'),
]

describe('buildHref', () => {
    it('подставляет path-параметры', () => {
        expect(buildHref(routes, 'user', { id: 42 })).toBe('/users/42')
    })

    it('строит index-маршрут', () => {
        expect(buildHref(routes, 'home')).toBe('/')
    })

    it('кодирует значения', () => {
        expect(buildHref(routes, 'blog', { slug: 'hello world' })).toBe('/blog/hello%20world')
    })

    it('добавляет query и пропускает null/undefined', () => {
        expect(buildHref(routes, 'doc', { guid: 'c065' }, { print: '1', empty: null, skip: undefined })).toBe(
            '/doc/c065?print=1',
        )
    })

    it('поддерживает regex-slug-имена slug/slug1', () => {
        expect(buildHref(routes, 'complex', { slug: 'a', slug1: 'b' })).toBe('/catalog/a/b')
    })

    it('бросает на неизвестный маршрут', () => {
        expect(() => buildHref(routes, 'ghost')).toThrow(/route "ghost" not found/)
    })

    it('бросает на отсутствующий параметр', () => {
        expect(() => buildHref(routes, 'user')).toThrow(/missing required param "id"/)
    })

    it('бросает на лишний параметр', () => {
        expect(() => buildHref(routes, 'user', { id: 1, name: 'x' })).toThrow(/unknown param "name"/)
    })

    it('бросает на пустой параметр', () => {
        expect(() => buildHref(routes, 'user', { id: '' })).toThrow(/must not be empty/)
    })
})

describe('href / каталог маршрутов', () => {
    afterEach(() => {
        setRoutesCatalog([])
    })

    it('бросает, пока каталог не засеян', () => {
        // Каталог мог быть засеян другим тестом — сбрасываем явно.
        setRoutesCatalog([])
        expect(() => href('user', { id: 1 })).toThrow(/routes catalog is not seeded/)
    })

    it('работает после setRoutesCatalog', () => {
        setRoutesCatalog(routes)
        expect(href('user', { id: 7 })).toBe('/users/7')
        expect(href('doc', { guid: 'a' }, { print: true })).toBe('/doc/a?print=true')
    })

    it('getRoutes возвращает засеянные маршруты', () => {
        setRoutesCatalog(routes)
        expect(getRoutes().map((item) => item.id)).toEqual(['home', 'user', 'blog', 'doc', 'complex'])
    })
})
