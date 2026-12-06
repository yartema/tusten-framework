import { describe, expect, it } from 'vitest'
import { buildHead } from '../../../../packages/tusten/src/server/ssr/html'
import type { PageMeta } from '../../../../packages/tusten/src/types'

/**
 * Минимальная meta для проверок `<head>`.
 *
 * @param title заголовок страницы.
 * @returns объект meta.
 */
function pageMeta(title = 'Главная'): PageMeta {
    return { title, meta: [], microdata: {} }
}

describe('buildHead: <html lang>', () => {
    it('рендерит lang из locale запроса', () => {
        const html = buildHead(pageMeta(), { cssLinksHtml: '', viteClientScript: '', locale: 'pt-BR' })
        expect(html.startsWith('<!DOCTYPE html><html lang="pt-BR"><head>')).toBe(true)
    })

    it('без locale (i18n выключен) — без атрибута', () => {
        const html = buildHead(pageMeta(), { cssLinksHtml: '', viteClientScript: '' })
        expect(html.startsWith('<!DOCTYPE html><html><head>')).toBe(true)
    })

    it('экранирует значение атрибута', () => {
        const html = buildHead(pageMeta(), {
            cssLinksHtml: '',
            viteClientScript: '',
            locale: 'x"><script>',
        })
        expect(html).toContain('<html lang="x&quot;&gt;&lt;script&gt;">')
    })

    it('кастомный контейнер: тег, id и атрибуты', () => {
        const html = buildHead(pageMeta(), {
            cssLinksHtml: '',
            viteClientScript: '',
            rootElement: {
                tag: 'main',
                id: 'app',
                attributes: { class: 'shell', 'data-x': 1, hidden: true },
            },
        })
        expect(html).toContain('</head><body><main id="app" data-tusten-root class="shell" data-x="1" hidden>')
    })

    it('без id — остаётся data-tusten-root', () => {
        const html = buildHead(pageMeta(), {
            cssLinksHtml: '',
            viteClientScript: '',
            rootElement: { tag: 'div', id: null, attributes: {} },
        })
        expect(html).toContain('</head><body><div data-tusten-root>')
    })

    it('экранирует id и атрибуты контейнера', () => {
        const html = buildHead(pageMeta(), {
            cssLinksHtml: '',
            viteClientScript: '',
            rootElement: {
                tag: 'div',
                id: 'a"b',
                attributes: { title: '"><script>' },
            },
        })
        expect(html).toContain('<div id="a&quot;b" data-tusten-root title="&quot;&gt;&lt;script&gt;">')
    })
})

describe('buildHead: <html>/<body> атрибуты', () => {
    it('рендерит атрибуты html и body из документа', () => {
        const html = buildHead(pageMeta(), {
            cssLinksHtml: '',
            viteClientScript: '',
            document: {
                html: { class: 'dark', 'data-theme': 'dark' },
                body: { class: 'antialiased', hidden: true },
            },
        })
        expect(html.startsWith('<!DOCTYPE html><html class="dark" data-theme="dark"><head>')).toBe(true)
        expect(html).toContain('</head><body class="antialiased" hidden><div id="root" data-tusten-root>')
    })

    it('атрибуты страницы ложатся поверх конфига, class склеивается', () => {
        const meta: PageMeta = {
            ...pageMeta(),
            document: { html: { class: 'theme-dark' }, body: { 'data-page': 'home' } },
        }
        const html = buildHead(meta, {
            cssLinksHtml: '',
            viteClientScript: '',
            document: { html: { class: 'app', 'data-app': '1' }, body: { class: 'antialiased' } },
        })
        expect(html.startsWith('<!DOCTYPE html><html class="app theme-dark" data-app="1"><head>')).toBe(true)
        expect(html).toContain('</head><body class="antialiased" data-page="home"><div id="root" data-tusten-root>')
    })

    it('locale побеждает статичный lang из конфига и страницы', () => {
        const meta: PageMeta = { ...pageMeta(), document: { html: { lang: 'en' } } }
        const html = buildHead(meta, {
            cssLinksHtml: '',
            viteClientScript: '',
            locale: 'pt-BR',
            document: { html: { lang: 'ru', class: 'dark' }, body: {} },
        })
        expect(html.startsWith('<!DOCTYPE html><html lang="pt-BR" class="dark"><head>')).toBe(true)
    })

    it('экранирует значения атрибутов документа', () => {
        const html = buildHead(pageMeta(), {
            cssLinksHtml: '',
            viteClientScript: '',
            document: { html: {}, body: { 'data-x': '"><script>' } },
        })
        expect(html).toContain('<body data-x="&quot;&gt;&lt;script&gt;">')
    })

    it('без document — теги без лишних атрибутов', () => {
        const html = buildHead(pageMeta(), { cssLinksHtml: '', viteClientScript: '' })
        expect(html).toContain('</head><body><div id="root" data-tusten-root>')
    })
})

describe('buildHead: дополнения страницы к <head>', () => {
    it('favicon, canonical, preload шрифта и noscript', () => {
        const meta: PageMeta = {
            ...pageMeta(),
            head: {
                favicon: '/favicon.ico',
                links: [{ rel: 'canonical', href: '/canonical' }],
                fonts: [{ href: '/font.woff2', type: 'font/woff2' }],
                noscript: '<meta http-equiv="refresh" content="0;url=/no-js">',
            },
        }
        const html = buildHead(meta, {
            cssLinksHtml: '<link rel="stylesheet" href="/app.css">',
            viteClientScript: '',
        })
        expect(html).toContain('<link rel="icon" href="/favicon.ico" data-tusten-page-head>')
        expect(html).toContain('<link rel="canonical" href="/canonical" data-tusten-page-head>')
        expect(html).toContain(
            '<link rel="preload" as="font" href="/font.woff2" crossorigin type="font/woff2" data-tusten-page-head>',
        )
        expect(html).toContain(
            '<noscript data-tusten-page-head><meta http-equiv="refresh" content="0;url=/no-js"></noscript>',
        )
        // Дополнения стоят до CSS: preload иконки/шрифта не должен ждать стилей.
        expect(html.indexOf('href="/favicon.ico"')).toBeLessThan(html.indexOf('rel="stylesheet"'))
    })

    it('crossorigin шрифта можно отключить, доп. атрибуты ссылки переопределяют базовые', () => {
        const meta: PageMeta = {
            ...pageMeta(),
            head: {
                links: [
                    {
                        rel: 'alternate',
                        href: '/en',
                        attributes: { hreflang: 'en', href: '/en-us' },
                    },
                ],
                fonts: [{ href: '/f.woff2', crossorigin: false }],
            },
        }
        const html = buildHead(meta, { cssLinksHtml: '', viteClientScript: '' })
        expect(html).toContain('<link rel="alternate" href="/en-us" hreflang="en" data-tusten-page-head>')
        expect(html).toContain('<link rel="preload" as="font" href="/f.woff2" data-tusten-page-head>')
    })

    it('экранирует favicon и атрибуты ссылок', () => {
        const meta: PageMeta = {
            ...pageMeta(),
            head: {
                favicon: '/x" onerror="alert(1)',
                links: [{ rel: 'canonical', href: '/a"><script>' }],
            },
        }
        const html = buildHead(meta, { cssLinksHtml: '', viteClientScript: '' })
        expect(html).toContain('href="/x&quot; onerror=&quot;alert(1)"')
        expect(html).toContain('href="/a&quot;&gt;&lt;script&gt;"')
    })

    it('meta-теги и JSON-LD помечены для замены на SPA-переходе', () => {
        const meta: PageMeta = {
            title: 'T',
            meta: [{ name: 'description', content: 'D' }],
            microdata: { '@type': 'Article' },
        }
        const html = buildHead(meta, { cssLinksHtml: '', viteClientScript: '' })
        expect(html).toContain('<meta name="description" content="D" data-tusten-page-meta>')
        expect(html).toContain('<script type="application/ld+json" data-tusten-page-microdata>')
    })
})
