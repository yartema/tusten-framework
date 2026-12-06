import { mergeDocumentAttributes } from '../core/document-attrs'
import { fontPreloadAttributes, linkAttributes } from '../core/head'
import type { MetaTag, PageAttributeValue, PageDocument, PageHead, PageMeta } from '../types'

/** Маркер meta-тегов, которыми управляет страница. */
const PAGE_META_MARK = 'data-tusten-page-meta'
/** Маркер `<link>`/`<noscript>`, которыми управляет страница. */
const PAGE_HEAD_MARK = 'data-tusten-page-head'
/** Маркер JSON-LD текущей страницы. */
const PAGE_MICRODATA_MARK = 'data-tusten-page-microdata'

/** Page-атрибуты, наложенные на `<html>`/`<body>` на прошлом переходе. */
let appliedKeys: { html: Set<string>; body: Set<string> } | null = null

/**
 * Собирает page-атрибуты, уже стоящие в DOM.
 *
 * Нужно лениво на первой навигации: HTML от SSR содержит и базовые атрибуты
 * (`client.document`), и атрибуты страницы. Ключи базовых известны из конфига —
 * всё остальное вернула страница, и это надо уметь снять при следующем переходе.
 *
 * @param el `<html>` или `<body>`.
 * @param base атрибуты из `client.document`.
 * @returns имена page-атрибутов.
 */
function collectPageKeys(el: HTMLElement, base: Record<string, PageAttributeValue>): Set<string> {
    const keys = new Set<string>()
    for (const attr of Array.from(el.attributes)) {
        // `lang` принадлежит i18n, а не странице.
        if (attr.name !== 'lang' && !(attr.name in base)) keys.add(attr.name)
    }
    return keys
}

/**
 * Применяет желаемые атрибуты и снимает устаревшие page-атрибуты.
 *
 * `lang` пропускается: локалью владеет i18n, иначе SPA-переход сломает
 * `<html lang>` после `setLocale`.
 *
 * @param el `<html>` или `<body>`.
 * @param desired итоговые атрибуты (конфиг + страница).
 * @param previous page-атрибуты прошлой страницы.
 * @returns page-атрибуты, применённые сейчас (для следующего перехода).
 */
function applyAttributes(
    el: HTMLElement,
    desired: Record<string, PageAttributeValue>,
    previous: Set<string>,
): Set<string> {
    for (const name of previous) {
        if (!(name in desired)) el.removeAttribute(name)
    }
    for (const [name, value] of Object.entries(desired)) {
        if (name === 'lang') continue
        el.setAttribute(name, value === true ? '' : String(value))
    }
    return new Set(Object.keys(desired).filter((name) => name !== 'lang'))
}

/**
 * Удаляет элементы, помеченные маркером.
 *
 * @param mark имя data-атрибута.
 */
function removeMarked(mark: string): void {
    for (const el of Array.from(document.head.querySelectorAll(`[${mark}]`))) el.remove()
}

/**
 * Устанавливает атрибуты элемента `<link>`; `false`/`undefined` пропускает,
 * `true` рендерит boolean-атрибут.
 *
 * @param el созданный `<link>`.
 * @param attrs атрибуты.
 */
function setAttributes(el: Element, attrs: Record<string, PageAttributeValue>): void {
    for (const [name, value] of Object.entries(attrs)) {
        if (value === false) continue
        el.setAttribute(name, value === true ? '' : String(value))
    }
}

/**
 * Заменяет `<link>`-дополнения страницы.
 *
 * `<noscript>` не обновляется: SPA-переход возможен только с включённым JS,
 * а серверный вариант уже отрендерен в HTML.
 *
 * @param head дополнения страницы.
 */
function applyPageHead(head?: PageHead): void {
    removeMarked(PAGE_HEAD_MARK)
    if (!head) return

    const append = (attrs: Record<string, PageAttributeValue>): void => {
        const el = document.createElement('link')
        setAttributes(el, attrs)
        el.setAttribute(PAGE_HEAD_MARK, '')
        document.head.appendChild(el)
    }

    if (head.favicon) append({ rel: 'icon', href: head.favicon })
    for (const link of head.links ?? []) append(linkAttributes(link))
    for (const font of head.fonts ?? []) append(fontPreloadAttributes(font))
}

/**
 * Проверяет, есть ли в `<head>` meta-тег с тем же `name`/`property`.
 *
 * После удаления page-тегов здесь остаются только «чужие» (например, из
 * `usePageMeta`): компонент важнее конфига страницы, поэтому такой тег не
 * дублируем.
 *
 * @param tag meta-тег страницы.
 * @returns `true`, если тег уже есть.
 */
function hasForeignMetaTag(tag: MetaTag): boolean {
    const attribute = tag.attribute ?? 'name'
    for (const el of Array.from(document.head.querySelectorAll('meta'))) {
        if (el.getAttribute(attribute) === tag.name) return true
    }
    return false
}

/**
 * Заменяет meta-теги и JSON-LD страницы.
 *
 * Полная замена page-тегов: сервер рендерит ровно один набор, и SPA-переход
 * должен давать ту же форму `<head>` (иначе теги предыдущей страницы «залипают»).
 * Теги, созданные компонентом (`usePageMeta`), не трогаем — компонент важнее.
 *
 * @param tags meta-теги.
 * @param microdata JSON-LD.
 */
function applyPageMetaTags(tags: MetaTag[], microdata: Record<string, unknown>): void {
    removeMarked(PAGE_META_MARK)
    removeMarked(PAGE_MICRODATA_MARK)

    for (const tag of tags) {
        if (hasForeignMetaTag(tag)) continue
        const el = document.createElement('meta')
        el.setAttribute(tag.attribute ?? 'name', tag.name)
        el.setAttribute('content', tag.content)
        el.setAttribute(PAGE_META_MARK, '')
        document.head.appendChild(el)
    }

    // JSON-LD компонента (usePageMeta) тоже важнее страницы.
    const hasForeignMicrodata = document.head.querySelector('script[type="application/ld+json"]') !== null
    if (!hasForeignMicrodata && Object.keys(microdata).length > 0) {
        const script = document.createElement('script')
        script.type = 'application/ld+json'
        script.textContent = JSON.stringify(microdata)
        script.setAttribute(PAGE_MICRODATA_MARK, '')
        document.head.appendChild(script)
    }
}

/**
 * Применяет `PageMeta` к документу: title, meta, JSON-LD, `<head>`-ссылки,
 * атрибуты `<html>`/`<body>`.
 *
 * Используется на клиентских SPA-переходах и при первом SPA-заходе без SSR.
 * Реализация идемпотентна: повторный вызов с той же meta не плодит теги.
 *
 * @param meta готовая meta маршрута (`resolveMeta`).
 * @param baseDocument статичные `client.document` — база для мержа атрибутов.
 */
export function applyPageMeta(meta: PageMeta, baseDocument?: PageDocument | null): void {
    if (typeof document === 'undefined') return

    const base = mergeDocumentAttributes(baseDocument, null)
    if (!appliedKeys) {
        appliedKeys = {
            html: collectPageKeys(document.documentElement, base.html),
            body: document.body ? collectPageKeys(document.body, base.body) : new Set<string>(),
        }
    }

    const desired = mergeDocumentAttributes(baseDocument, meta.document)
    appliedKeys.html = applyAttributes(document.documentElement, desired.html, appliedKeys.html)
    if (document.body) {
        appliedKeys.body = applyAttributes(document.body, desired.body, appliedKeys.body)
    }

    if (meta.title) document.title = meta.title
    applyPageMetaTags(meta.meta, meta.microdata)
    applyPageHead(meta.head)
}

/**
 * Сбрасывает внутреннее состояние page-атрибутов.
 *
 * Нужен тестам и повторной инициализации клиента (SSR-гидрация после soft-reload):
 * без сброса ключи от прошлого документа считались бы актуальными.
 */
export function resetPageMeta(): void {
    appliedKeys = null
}
