import type { FontPreload, HeadLink, PageAttributeValue, PageHead } from '../types'

/**
 * Мержит дополнения к `<head>` по приоритету: чем позже источник, тем он важнее.
 *
 * `links`/`fonts` конкатенируются в порядке источников, `favicon`/`noscript`
 * переопределяются. Так глобальные значения `client.head` становятся дефолтом,
 * а страница (`metaConfig.head`) и результат `readMethod`/`getMetaCallback` —
 * последовательными override'ами.
 *
 * @param heads источники в порядке возрастания приоритета.
 * @returns объект или `undefined`, если дополнений нет.
 */
export function mergePageHead(...heads: Array<PageHead | undefined>): PageHead | undefined {
    let favicon: string | undefined
    let noscript: string | undefined
    const links: HeadLink[] = []
    const fonts: FontPreload[] = []

    for (const head of heads) {
        if (!head) continue
        if (head.favicon !== undefined) favicon = head.favicon
        if (head.noscript !== undefined) noscript = head.noscript
        if (head.links) links.push(...head.links)
        if (head.fonts) fonts.push(...head.fonts)
    }

    if (favicon === undefined && links.length === 0 && fonts.length === 0 && noscript === undefined) {
        return undefined
    }

    const merged: PageHead = {}
    if (favicon !== undefined) merged.favicon = favicon
    if (links.length > 0) merged.links = links
    if (fonts.length > 0) merged.fonts = fonts
    if (noscript !== undefined) merged.noscript = noscript
    return merged
}

/**
 * Собирает атрибуты `<link>` из описания.
 *
 * Общая реализация для SSR (`buildHead`) и клиента (`applyPageMeta`):
 * порядок/набор атрибутов не должен расходиться, иначе SPA-переход
 * перепишет `<head>` не так, как сервер.
 *
 * @param link описание из `PageHead.links`.
 * @returns атрибуты; `link.attributes` переопределяют базовые.
 */
export function linkAttributes(link: HeadLink): Record<string, PageAttributeValue> {
    const attrs: Record<string, PageAttributeValue> = { rel: link.rel, href: link.href }
    if (link.as) attrs.as = link.as
    if (link.type) attrs.type = link.type
    if (link.sizes) attrs.sizes = link.sizes
    if (link.media) attrs.media = link.media
    if (link.crossorigin !== undefined) attrs.crossorigin = link.crossorigin
    return { ...attrs, ...(link.attributes ?? {}) }
}

/**
 * Собирает атрибуты preload'а шрифта (`<link rel="preload" as="font">`).
 *
 * `crossorigin` по умолчанию `true`: шрифты запрашиваются в CORS-режиме,
 * и preload без него браузер игнорирует (получается лишний запрос).
 *
 * @param font описание из `PageHead.fonts`.
 * @returns атрибуты.
 */
export function fontPreloadAttributes(font: FontPreload): Record<string, PageAttributeValue> {
    const attrs: Record<string, PageAttributeValue> = {
        rel: 'preload',
        as: 'font',
        href: font.href,
        crossorigin: font.crossorigin ?? true,
    }
    if (font.type) attrs.type = font.type
    return attrs
}
