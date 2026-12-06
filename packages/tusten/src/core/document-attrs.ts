import type { PageAttributeValue, PageDocument } from '../types'

/** Нормализованные атрибуты `<html>`/`<body>`. */
export interface MergedDocumentAttributes {
    /** Атрибуты `<html>`. */
    html: Record<string, PageAttributeValue>
    /** Атрибуты `<body>`. */
    body: Record<string, PageAttributeValue>
}

/**
 * Склеивает два списка CSS-классов без дублей, сохраняя порядок.
 *
 * @param base классы из `client.document`.
 * @param page классы страницы.
 * @returns строка классов.
 */
function joinClass(base: string, page: string): string {
    const seen = new Set<string>()
    for (const token of `${base} ${page}`.split(/\s+/)) {
        if (token) seen.add(token)
    }
    return Array.from(seen).join(' ')
}

/**
 * Мержит атрибуты одного тега: страница переопределяет конфиг, `class` — конкатенация.
 *
 * @param base атрибуты из `client.document`.
 * @param page атрибуты страницы.
 * @returns новый объект атрибутов (base не мутируется).
 */
function mergeAttributes(
    base: Record<string, PageAttributeValue> | undefined,
    page: Record<string, PageAttributeValue> | undefined,
): Record<string, PageAttributeValue> {
    const merged: Record<string, PageAttributeValue> = { ...(base ?? {}) }
    for (const [name, value] of Object.entries(page ?? {})) {
        if (name === 'class' && typeof merged.class === 'string' && typeof value === 'string') {
            merged.class = joinClass(merged.class, value)
        } else {
            merged[name] = value
        }
    }
    return merged
}

/**
 * Мержит атрибуты `<html>`/`<body>` из конфига и страницы.
 *
 * Одна реализация на SSR и клиент: иначе гидрация `document` разойдётся
 * с серверным HTML (и `class` на странице «мигнёт»).
 *
 * @param base статичные атрибуты `client.document` (может быть `undefined`).
 * @param page атрибуты страницы из `metaConfig.document` / метода (может быть `undefined`).
 * @returns нормализованные атрибуты обоих тегов.
 */
export function mergeDocumentAttributes(
    base?: PageDocument | null,
    page?: PageDocument | null,
): MergedDocumentAttributes {
    return {
        html: mergeAttributes(base?.html, page?.html),
        body: mergeAttributes(base?.body, page?.body),
    }
}
