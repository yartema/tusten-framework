import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TustenError } from '../../core/errors'
import type { ResolvedSpaShellConfig } from '../../types'

/**
 * CSS встроенной заглушки SPA-шела.
 *
 * Стили инлайнятся в `<head>` до CSS-ссылок: спиннер должен быть виден, даже
 * когда пользовательские стили ещё не загрузились. Селекторы на `data-*`,
 * чтобы не пересекаться с прикладными классами.
 */
export const SPA_SKELETON_CSS = `[data-tusten-spa-skeleton]{display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;min-height:100vh;min-height:100svh}[data-tusten-spa-spinner]{width:32px;height:32px;border:3px solid color-mix(in srgb,currentColor 20%,transparent);border-top-color:currentColor;border-radius:50%;animation:tusten-spa-spin .8s linear infinite}[data-tusten-spa-skeleton-text]{font:14px/1.4 system-ui,sans-serif}[data-tusten-spa-noscript]{display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;font:14px/1.5 system-ui,sans-serif;text-align:center}@keyframes tusten-spa-spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){[data-tusten-spa-spinner]{animation:none}}`

/** HTML встроенной заглушки: спиннер + подпись для скринридера. */
export const SPA_SKELETON_HTML = `<div data-tusten-spa-skeleton role="status" aria-live="polite"><span data-tusten-spa-spinner aria-hidden="true"></span><span data-tusten-spa-skeleton-text>Загрузка…</span></div>`

/** Сообщение для браузеров с выключенным JavaScript. */
export const SPA_NOSCRIPT_HTML = `<noscript><div data-tusten-spa-noscript>Для работы приложения включите JavaScript.</div></noscript>`

/** Готовая разметка заглушки SPA-шела. */
export interface SpaPlaceholder {
    /** HTML внутри контейнера приложения (без `<noscript>`). */
    html: string
    /** Дополнительная разметка для `<head>`; пустая строка — не нужна. */
    headHtml: string
}

/**
 * Собирает встроенную заглушку по режиму.
 *
 * @param mode режим заглушки.
 * @returns HTML и инлайн-CSS (для `'empty'` — пустые строки).
 */
function builtinPlaceholder(mode: 'skeleton' | 'empty'): SpaPlaceholder {
    if (mode === 'empty') return { html: '', headHtml: '' }
    return {
        html: SPA_SKELETON_HTML,
        headHtml: `<style data-tusten-spa-shell>${SPA_SKELETON_CSS}</style>`,
    }
}

/**
 * Резолвит заглушку SPA-шела.
 *
 * Кастомный компонент рендерится на сервере в статичный HTML: он не получает
 * провайдеров и не должен зависеть от данных. Ошибка загрузки или рендера не
 * роняет запрос — используется режим `mode` (по умолчанию `'skeleton'`),
 * причина уходит в консоль.
 *
 * @param config нормализованная секция `client.spaShell`.
 * @param loadModule загрузчик SSR-модулей по спеке.
 * @returns готовая разметка заглушки.
 */
export async function resolveSpaPlaceholder(
    config: ResolvedSpaShellConfig,
    loadModule: (spec: string) => Promise<unknown>,
): Promise<SpaPlaceholder> {
    if (!config.component) return builtinPlaceholder(config.mode)

    try {
        const loaded = await loadModule(config.component)
        if (typeof loaded !== 'function') {
            throw new TustenError(`client.spaShell.component is not a component: ${config.component}`)
        }
        const html = renderToStaticMarkup(createElement(loaded as ComponentType))
        return { html, headHtml: '' }
    } catch (err) {
        console.warn(
            `[tusten] failed to render client.spaShell.component "${config.component}", ` +
                `fallback to "${config.mode}":`,
            err,
        )
        return builtinPlaceholder(config.mode)
    }
}
