import type { PageMeta, ResolvedDocumentConfig, ResolvedRootElement } from '../../types'
import { buildHead, type DocumentTail } from './html'
import { SPA_NOSCRIPT_HTML } from './spa-placeholder'

/** Опции SPA-шелла. */
export interface SpaShellOptions {
    /** Meta страницы (статика из `metaConfig`). */
    meta: PageMeta
    /** Готовые `<link rel="stylesheet">`. */
    cssLinksHtml: string
    /** `<script>` Vite-клиента (dev). */
    viteClientScript: string
    /** Locale для `<html lang>`; `undefined` — без атрибута. */
    locale?: string
    /** Контейнер приложения. */
    rootElement: ResolvedRootElement
    /** Статичные атрибуты `<html>` и `<body>`. */
    document?: ResolvedDocumentConfig
    /** Фабрика хвоста документа. */
    documentTail: DocumentTail
    /** Boot-скрипт `window.__ROOT_I18N__` (пустая строка, если i18n выключен). */
    i18nBoot: string
    /** HTML заглушки внутри контейнера; `undefined` — пустой контейнер. */
    placeholderHtml?: string
    /** Дополнительная разметка `<head>` (стили заглушки). */
    headHtml?: string
}

/**
 * Собирает документ SPA (`config.ssr: false` / `route.ssr: false` / `?noSSR=true`).
 *
 * HTML пустой: данные и meta подтянет клиент; сервер сообщает только режим,
 * locale и bootstrap-состояние.
 *
 * @param options meta, ассеты и хвост документа.
 * @returns полный HTML-документ.
 */
export function renderSpaShell(options: SpaShellOptions): string {
    const head = buildHead(options.meta, {
        cssLinksHtml: options.cssLinksHtml,
        viteClientScript: options.viteClientScript,
        locale: options.locale,
        rootElement: options.rootElement,
        document: options.document,
        headHtml: options.headHtml,
    })
    return (
        head + (options.placeholderHtml ?? '') + SPA_NOSCRIPT_HTML + options.documentTail(false, '', options.i18nBoot)
    )
}
