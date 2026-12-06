import { describe, expect, it, vi } from 'vitest'
import { resolveMeta } from '../../../packages/tusten/src/core/meta-resolver'
import type { TustenRoute, TustenRouter } from '../../../packages/tusten/src/types'

function makeRoute(metaConfig: TustenRoute['metaConfig']): TustenRoute {
    return {
        id: 'home',
        metaConfig,
        contentConfig: {
            workspaceConfig: { template: 'x' },
            prefetchConfig: { configLoader: 'x' },
        },
    }
}

const router: TustenRouter = { id: 'home', path: '/', params: {}, query: {}, request: null }

describe('resolveMeta', () => {
    it('fallback title — Страница', async () => {
        const m = await resolveMeta(makeRoute(undefined), router, 'http://x/', async () => null)
        expect(m.title).toBe('Страница')
        expect(m.meta).toEqual([])
        expect(m.microdata).toEqual({})
    })

    it('статический title', async () => {
        const m = await resolveMeta(makeRoute({ title: 'Custom' }), router, 'http://x/', async () => null)
        expect(m.title).toBe('Custom')
    })

    it('статические meta + microdata', async () => {
        const m = await resolveMeta(
            makeRoute({
                meta: [{ name: 'description', content: 'X' }],
                microdata: { '@type': 'A' },
            }),
            router,
            'http://x/',
            async () => null,
        )
        expect(m.meta).toEqual([{ name: 'description', content: 'X' }])
        expect(m.microdata).toEqual({ '@type': 'A' })
    })

    it('getMetaCallback — мерж со статикой', async () => {
        const fn = vi.fn(async () => ({
            meta: [{ name: 'og:title', content: 'FromFn', attribute: 'property' as const }],
            microdata: { extra: true },
        }))
        const loadModule = vi.fn(async () => fn)

        const m = await resolveMeta(
            makeRoute({
                title: 'T',
                meta: [{ name: 'description', content: 'Static' }],
                microdata: { '@type': 'A' },
                getMetaCallback: 'x:y',
            }),
            router,
            'http://x/',
            loadModule,
        )
        expect(fn).toHaveBeenCalled()
        expect(m.meta).toHaveLength(2) // static + fromFn
        expect(m.meta[0].name).toBe('description')
        expect(m.meta[1].name).toBe('og:title')
        expect(m.microdata).toEqual({ '@type': 'A', extra: true })
    })

    it('getMetaCallback ошибка — warn + статика', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const loadModule = vi.fn(async () => {
            throw new Error('boom')
        })
        const m = await resolveMeta(
            makeRoute({
                title: 'T',
                meta: [{ name: 'description', content: 'Static' }],
                getMetaCallback: 'x:y',
            }),
            router,
            'http://x/',
            loadModule,
        )
        expect(warn).toHaveBeenCalled()
        expect(m.meta).toEqual([{ name: 'description', content: 'Static' }])
    })

    it('title из метода переопределяет статический', async () => {
        const fn = vi.fn(async () => ({
            title: 'From Method',
            meta: [],
            microdata: {},
        }))
        const loadModule = vi.fn(async () => fn)

        const m = await resolveMeta(
            makeRoute({ title: 'Static', getMetaCallback: 'x:y' }),
            router,
            'http://x/',
            loadModule,
        )
        expect(m.title).toBe('From Method')
    })

    it('fallback на metaConfig.title если метод не вернул title', async () => {
        const fn = vi.fn(async () => ({
            meta: [{ name: 'description', content: 'X' }],
            microdata: {},
        }))
        const loadModule = vi.fn(async () => fn)

        const m = await resolveMeta(
            makeRoute({ title: 'Static', getMetaCallback: 'x:y' }),
            router,
            'http://x/',
            loadModule,
        )
        expect(m.title).toBe('Static')
    })

    it('без document/head — поля не появляются', async () => {
        const m = await resolveMeta(makeRoute({ title: 'T' }), router, 'http://x/', async () => null)
        expect(m.document).toBeUndefined()
        expect(m.head).toBeUndefined()
    })

    it('document: статика + метод, class склеивается', async () => {
        const fn = vi.fn(async () => ({
            document: { html: { class: 'theme-dark' }, body: { 'data-page': 'home' } },
        }))
        const m = await resolveMeta(
            makeRoute({
                document: { html: { class: 'app', 'data-app': '1' } },
                getMetaCallback: 'x:y',
            }),
            router,
            'http://x/',
            async () => fn,
        )
        expect(m.document).toEqual({
            html: { class: 'app theme-dark', 'data-app': '1' },
            body: { 'data-page': 'home' },
        })
    })

    it('head: links/fonts конкатенируются, favicon/noscript переопределяются', async () => {
        const fn = vi.fn(async () => ({
            head: {
                favicon: '/dynamic.ico',
                noscript: '<meta http-equiv="refresh" content="0;url=/no-js">',
                links: [{ rel: 'canonical', href: '/dynamic' }],
                fonts: [{ href: '/font-dynamic.woff2' }],
            },
        }))
        const m = await resolveMeta(
            makeRoute({
                head: {
                    favicon: '/static.ico',
                    noscript: 'static',
                    links: [{ rel: 'manifest', href: '/manifest.json' }],
                    fonts: [{ href: '/font-static.woff2' }],
                },
                getMetaCallback: 'x:y',
            }),
            router,
            'http://x/',
            async () => fn,
        )
        expect(m.head?.favicon).toBe('/dynamic.ico')
        expect(m.head?.noscript).toBe('<meta http-equiv="refresh" content="0;url=/no-js">')
        expect(m.head?.links?.map((l) => l.rel)).toEqual(['manifest', 'canonical'])
        expect(m.head?.fonts?.map((f) => f.href)).toEqual(['/font-static.woff2', '/font-dynamic.woff2'])
    })

    it('head: client.head — дефолт приложения, страница переопределяет favicon', async () => {
        const m = await resolveMeta(
            makeRoute({
                head: {
                    favicon: '/page.ico',
                    links: [{ rel: 'canonical', href: '/page' }],
                },
                getMetaCallback: 'x:y',
            }),
            router,
            'http://x/',
            async () => async () => ({}),
            {
                favicon: '/global.ico',
                noscript: 'global-noscript',
                links: [{ rel: 'manifest', href: '/manifest.json' }],
                fonts: [{ href: '/font-global.woff2' }],
            },
        )
        expect(m.head?.favicon).toBe('/page.ico')
        expect(m.head?.noscript).toBe('global-noscript')
        expect(m.head?.links?.map((l) => l.rel)).toEqual(['manifest', 'canonical'])
        expect(m.head?.fonts?.map((f) => f.href)).toEqual(['/font-global.woff2'])
    })

    it('head: без client.head и metaConfig.head — поля нет', async () => {
        const m = await resolveMeta(makeRoute({ title: 'T' }), router, 'http://x/', async () => null, undefined)
        expect(m.head).toBeUndefined()
    })

    it('head: глобальный client.head применяется, если у страницы своего нет', async () => {
        const m = await resolveMeta(makeRoute({ title: 'T' }), router, 'http://x/', async () => null, {
            favicon: '/global.ico',
        })
        expect(m.head).toEqual({ favicon: '/global.ico' })
    })

    it('ошибка метода не ломает статичный document/head', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const m = await resolveMeta(
            makeRoute({
                head: { favicon: '/static.ico' },
                document: { body: { class: 'page' } },
                getMetaCallback: 'x:y',
            }),
            router,
            'http://x/',
            async () => {
                throw new Error('boom')
            },
        )
        expect(warn).toHaveBeenCalled()
        expect(m.head).toEqual({ favicon: '/static.ico' })
        expect(m.document).toEqual({ html: {}, body: { class: 'page' } })
    })
})
