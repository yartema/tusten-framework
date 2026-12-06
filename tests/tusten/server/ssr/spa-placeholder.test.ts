import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
    resolveSpaPlaceholder,
    SPA_NOSCRIPT_HTML,
    SPA_SKELETON_CSS,
} from '../../../../packages/tusten/src/server/ssr/spa-placeholder'

describe('resolveSpaPlaceholder', () => {
    it('skeleton — встроенная разметка и инлайн-CSS', async () => {
        const placeholder = await resolveSpaPlaceholder({ mode: 'skeleton', component: null }, vi.fn())
        expect(placeholder.html).toContain('data-tusten-spa-skeleton')
        expect(placeholder.headHtml).toContain('<style data-tusten-spa-shell>')
        expect(placeholder.headHtml).toContain(SPA_SKELETON_CSS)
        expect(SPA_NOSCRIPT_HTML).toContain('включите JavaScript')
    })

    it('empty — пустой контейнер без стилей', async () => {
        const placeholder = await resolveSpaPlaceholder({ mode: 'empty', component: null }, vi.fn())
        expect(placeholder).toEqual({ html: '', headHtml: '' })
    })

    it('кастомный компонент рендерится в статичный HTML', async () => {
        const loadModule = vi.fn(
            async () =>
                function Shell() {
                    return createElement('p', { 'data-testid': 'shell' }, 'Загрузка приложения')
                },
        )

        const placeholder = await resolveSpaPlaceholder(
            { mode: 'skeleton', component: 'shared/Skeleton:Shell' },
            loadModule,
        )

        expect(loadModule).toHaveBeenCalledWith('shared/Skeleton:Shell')
        expect(placeholder.html).toBe('<p data-testid="shell">Загрузка приложения</p>')
        expect(placeholder.headHtml).toBe('')
    })

    it('не компонент — fallback на mode + предупреждение', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const placeholder = await resolveSpaPlaceholder({ mode: 'empty', component: 'shared/Skeleton' }, async () => ({
            default: 'not a component',
        }))

        expect(placeholder).toEqual({ html: '', headHtml: '' })
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('client.spaShell.component'), expect.any(Error))
        warn.mockRestore()
    })

    it('ошибка загрузки — fallback на skeleton', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const placeholder = await resolveSpaPlaceholder({ mode: 'skeleton', component: 'shared/Missing' }, async () => {
            throw new Error('module not found')
        })

        expect(placeholder.html).toContain('data-tusten-spa-skeleton')
        expect(placeholder.headHtml).toContain('<style data-tusten-spa-shell>')
        expect(warn).toHaveBeenCalled()
        warn.mockRestore()
    })
})
