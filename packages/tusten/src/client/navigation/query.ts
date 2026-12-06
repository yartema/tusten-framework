/**
 * Значение одного ключа в `nav.setQuery()`.
 *
 * `undefined` и `null` удаляют параметр. Пустая строка — валидное значение:
 * `?filter=` и «параметра нет» — разные состояния.
 */
export type QueryPatchValue = string | number | boolean | null | undefined

/** Патч query-параметров: merge поверх текущего URL. */
export type QueryPatch = Record<string, QueryPatchValue>

/** Опции `nav.setQuery()`. */
export interface SetQueryOptions {
    /**
     * Как обновить history.
     *
     * По умолчанию `'push'` (как `Reference` в Wasaby): back закрывает модалку,
     * возвращает прошлый таб. Для шумных фильтров используйте `'replace'`.
     */
    history?: 'push' | 'replace'
    /**
     * Перезапускать лоадеры страницы.
     *
     * По умолчанию `false`: query меняет UI-состояние (модалка, таб), а данные
     * остаются прежними. `true` — обычный переход через `navigate`, чтобы
     * `getConfig` / `loadData` увидели новый `router.query`.
     */
    reload?: boolean
}

/**
 * Применяет патч к query-строке.
 *
 * Чистая функция: используется и client-entry, и тестами. Порядок существующих
 * ключей сохраняется, новые добавляются в конец.
 *
 * @param search текущая query-строка (с `?` или без).
 * @param patch патч.
 * @returns новая query-строка без `?`.
 */
export function patchQuery(search: string, patch: QueryPatch): string {
    const params = new URLSearchParams(search)
    for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === null) {
            params.delete(key)
        } else {
            params.set(key, String(value))
        }
    }
    return params.toString()
}
