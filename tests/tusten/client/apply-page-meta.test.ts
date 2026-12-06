// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { applyPageMeta, resetPageMeta } from '../../../packages/tusten/src/client/apply-page-meta'
import type { PageMeta } from '../../../packages/tusten/src/types'

const baseDocument = {
    html: { class: 'app' },
    body: { class: 'antialiased' },
}

/**
 * Собирает минимальную meta страницы.
 *
 * @param overrides поля поверх дефолтов.
 * @returns meta.
 */
function pageMeta(overrides: Partial<PageMeta> = {}): PageMeta {
    return { title: 'Страница', meta: [], microdata: {}, ...overrides }
}

beforeEach(() => {
    resetPageMeta()
    document.head.innerHTML = ''
    document.documentElement.removeAttribute('class')
    document.documentElement.removeAttribute('lang')
    document.documentElement.removeAttribute('dir')
    document.documentElement.removeAttribute('data-theme')
    document.body.removeAttribute('class')
    document.body.removeAttribute('data-page')
    document.title = ''
})

describe('applyPageMeta', () => {
    it('применяет title, meta, JSON-LD, ссылки и атрибуты документа', () => {
        document.documentElement.setAttribute('class', 'app')
        document.body.setAttribute('class', 'antialiased')

        applyPageMeta(
            pageMeta({
                title: 'Главная',
                meta: [{ name: 'description', content: 'D' }],
                microdata: { '@type': 'Article' },
                document: { html: { class: 'theme-dark' }, body: { 'data-page': 'home' } },
                head: {
                    favicon: '/favicon.ico',
                    links: [{ rel: 'canonical', href: '/canonical' }],
                    fonts: [{ href: '/font.woff2', type: 'font/woff2' }],
                },
            }),
            baseDocument,
        )

        expect(document.title).toBe('Главная')
        expect(document.documentElement.getAttribute('class')).toBe('app theme-dark')
        expect(document.body.getAttribute('class')).toBe('antialiased')
        expect(document.body.getAttribute('data-page')).toBe('home')

        expect(document.head.querySelector('[data-tusten-page-meta]')?.getAttribute('content')).toBe('D')
        expect(document.head.querySelector('[data-tusten-page-microdata]')?.textContent).toBe('{"@type":"Article"}')
        expect(document.head.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe('/favicon.ico')
        expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('/canonical')

        const font = document.head.querySelector('link[rel="preload"]')
        expect(font?.getAttribute('as')).toBe('font')
        expect(font?.getAttribute('href')).toBe('/font.woff2')
        expect(font?.hasAttribute('crossorigin')).toBe(true)
    })

    it('следующий переход снимает page-атрибуты и page-теги прошлой страницы', () => {
        document.documentElement.setAttribute('class', 'app')
        document.body.setAttribute('class', 'antialiased')

        applyPageMeta(
            pageMeta({
                title: 'Первая',
                meta: [{ name: 'description', content: 'one' }],
                microdata: { '@type': 'Article' },
                document: { html: { class: 'theme-dark' }, body: { 'data-page': 'one' } },
                head: { favicon: '/one.ico' },
            }),
            baseDocument,
        )

        applyPageMeta(pageMeta({ title: 'Вторая' }), baseDocument)

        expect(document.documentElement.getAttribute('class')).toBe('app')
        expect(document.body.hasAttribute('data-page')).toBe(false)
        expect(document.head.querySelector('[data-tusten-page-head]')).toBeNull()
        expect(document.head.querySelector('[data-tusten-page-meta]')).toBeNull()
        expect(document.head.querySelector('[data-tusten-page-microdata]')).toBeNull()
        expect(document.title).toBe('Вторая')
    })

    it('снимает атрибуты SSR-страницы, которых нет в client.document', () => {
        // Так выглядит HTML после SSR: базовые атрибуты + атрибуты страницы.
        document.documentElement.setAttribute('class', 'app ssr-page')
        document.documentElement.setAttribute('data-ssr', '1')
        document.body.setAttribute('class', 'antialiased')

        applyPageMeta(pageMeta({ title: 'Другая' }), baseDocument)

        expect(document.documentElement.getAttribute('class')).toBe('app')
        expect(document.documentElement.hasAttribute('data-ssr')).toBe(false)
    })

    it('не трогает lang — им владеет i18n', () => {
        document.documentElement.setAttribute('lang', 'ru')

        applyPageMeta(pageMeta({ document: { html: { lang: 'en', dir: 'rtl' } } }), baseDocument)

        expect(document.documentElement.getAttribute('lang')).toBe('ru')
        expect(document.documentElement.getAttribute('dir')).toBe('rtl')
    })

    it('идемпотентен: повторный вызов не плодит теги', () => {
        document.documentElement.setAttribute('class', 'app')
        document.body.setAttribute('class', 'antialiased')

        const meta = pageMeta({
            meta: [{ name: 'description', content: 'D' }],
            head: { favicon: '/favicon.ico' },
        })

        applyPageMeta(meta, baseDocument)
        applyPageMeta(meta, baseDocument)

        expect(document.head.querySelectorAll('[data-tusten-page-meta]')).toHaveLength(1)
        expect(document.head.querySelectorAll('[data-tusten-page-head]')).toHaveLength(1)
    })

    it('не перетирает meta-теги и JSON-LD, созданные компонентом', () => {
        const manual = document.createElement('meta')
        manual.setAttribute('name', 'description')
        manual.setAttribute('content', 'component')
        document.head.appendChild(manual)

        const ld = document.createElement('script')
        ld.type = 'application/ld+json'
        ld.textContent = '{"from":"component"}'
        document.head.appendChild(ld)

        applyPageMeta(
            pageMeta({
                meta: [{ name: 'description', content: 'page' }],
                microdata: { from: 'page' },
            }),
            baseDocument,
        )

        expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1)
        expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe('component')
        expect(document.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(1)
        expect(document.head.querySelector('script[type="application/ld+json"]')?.textContent).toBe(
            '{"from":"component"}',
        )
    })
})
