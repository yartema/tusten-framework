/** Один мета-тег. */
export interface MetaTag {
    name: string
    content: string
    /** HTML-атрибут: `name` (дефолт) или `property` (Open Graph, Twitter). */
    attribute?: 'name' | 'property'
}

/** Значение HTML-атрибута в конфиге `<head>`/`<html>`/`<body>`. */
export type PageAttributeValue = string | number | boolean

/**
 * `<link>` в `<head>` страницы.
 *
 * Для типовых ресурсов есть поля (`as`, `type`, `sizes`), остальное — в
 * `attributes` (`hreflang`, `color`, `imagesrcset`, ...).
 */
export interface HeadLink {
    /** Обязательный `rel` (`canonical`, `manifest`, `preconnect`, ...). */
    rel: string
    /** Обязательный `href`. */
    href: string
    /** `as` для `preload`/`prefetch` (`font`, `image`, `script`, `style`). */
    as?: string
    /** MIME-тип ресурса. */
    type?: string
    /** `sizes` (иконки, `srcset`). */
    sizes?: string
    /** `media`-условие. */
    media?: string
    /** `crossorigin`: `true` — boolean-атрибут, строка — значение. */
    crossorigin?: boolean | 'anonymous' | 'use-credentials'
    /** Произвольные дополнительные атрибуты. */
    attributes?: Record<string, PageAttributeValue>
}

/** Предзагрузка шрифта (`<link rel="preload" as="font">`). */
export interface FontPreload {
    /** URL файла шрифта. */
    href: string
    /** MIME-тип (`font/woff2`); без него браузер не применит preload. */
    type?: string
    /**
     * `crossorigin`. По умолчанию `true`: браузер запрашивает шрифты в CORS-режиме,
     * и preload без `crossorigin` будет проигнорирован (лишний запрос).
     */
    crossorigin?: boolean | 'anonymous' | 'use-credentials'
}

/**
 * Дополнения к `<head>` страницы.
 *
 * Базовый дефолт задаётся в `client.head`, статика страницы — в
 * `metaConfig.head`, динамика — в результате `readMethod`/`getMetaCallback`:
 * `links`/`fonts` конкатенируются, `favicon`/`noscript` переопределяются.
 */
export interface PageHead {
    /** `<link rel="icon" href>`. */
    favicon?: string
    /** Прочие `<link>`: canonical, manifest, preconnect, alternate, ... */
    links?: HeadLink[]
    /** `<link rel="preload" as="font">` — меньше FOUT/CLS. */
    fonts?: FontPreload[]
    /**
     * Разметка внутри `<noscript>` в `<head>` (сырой HTML).
     *
     * Например, редирект на серверную страницу без JS:
     * `<meta http-equiv="refresh" content="0;url=/no-js">`.
     * На клиентских SPA-переходах не обновляется: JS уже работает.
     */
    noscript?: string
}

/**
 * Атрибуты `<html>`/`<body>` конкретной страницы.
 *
 * Мерж с `client.document`: страница переопределяет конфиг, `class`
 * конкатенируется (базовый + страницы). `lang` на клиенте не трогается —
 * языком владеет i18n.
 */
export interface PageDocument {
    /** Атрибуты `<html>`. */
    html?: Record<string, PageAttributeValue>
    /** Атрибуты `<body>`. */
    body?: Record<string, PageAttributeValue>
}

/** Возврат `readMethod` / `getMetaCallback`. */
export interface MetaResult {
    /** Динамический `<title>`. Переопределяет `metaConfig.title`. */
    title?: string
    meta?: MetaTag[]
    microdata?: Record<string, unknown>
    /** Динамические атрибуты `<html>`/`<body>` (тема, `dir`, `data-*`). */
    document?: PageDocument
    /** Динамические дополнения к `<head>` (favicon, canonical, шрифты). */
    head?: PageHead
}

/** Конфиг meta для маршрута. */
export interface MetaConfig {
    readMethod?: string
    getMetaCallback?: string
    cache?: number
    title?: string
    meta?: MetaTag[]
    microdata?: Record<string, unknown>
    /** Статичные атрибуты `<html>`/`<body>` этой страницы. */
    document?: PageDocument
    /** Статичные дополнения к `<head>` этой страницы. */
    head?: PageHead
}

/** Готовая meta для рендера. */
export interface PageMeta {
    title: string
    meta: MetaTag[]
    microdata: Record<string, unknown>
    /** Атрибуты документа: `client.document` + `metaConfig.document` + метод. */
    document?: PageDocument
    /** Дополнения к `<head>`: `client.head` + статика + результат метода. */
    head?: PageHead
}
