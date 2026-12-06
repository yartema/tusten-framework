import { useCallback } from 'react'
import type { QueryPatchValue, SetQueryOptions } from '../navigation/query'
import { useNavigation } from './useNavigation'

/** Опции `useQueryState()`. */
export interface UseQueryStateOptions extends SetQueryOptions {
    /**
     * Значение, если параметра нет в URL.
     *
     * В URL не записывается: это только fallback для чтения. Чтобы вернуть
     * состояние «параметра нет», вызовите setter с `undefined`.
     */
    defaultValue?: string
}

/**
 * Состояние UI, привязанное к query-параметру.
 *
 * Заменяет ручную сборку `URLSearchParams` и даёт Wasaby-подобное поведение
 * «параметр есть — модалка открыта, параметра нет — закрыта», но без второй
 * системы матчинга: query ортогонален маршруту и не ломает SSR/SPA-пайплайн.
 *
 * ```tsx
 * const [tab, setTab] = useQueryState('tab', { defaultValue: 'all' })
 * const [taskId, setTaskId] = useQueryState('task')
 *
 * setTab('users')      // ?tab=users (push)
 * setTab(undefined)    // параметр удалён
 * setTaskId('42')      // ?task=42 — back закроет модалку
 * ```
 *
 * Значения — строки; `undefined` / `null` удаляют параметр. Для фильтров,
 * которые влияют на данные, передайте `{ reload: true }`.
 *
 * @param key имя query-параметра.
 * @param options default-значение, история и режим перезагрузки.
 * @returns текущее значение и setter.
 */
export function useQueryState(
    key: string,
    options: UseQueryStateOptions = {},
): [string | undefined, (value: QueryPatchValue) => void] {
    const nav = useNavigation()
    const value = nav.query[key] ?? options.defaultValue
    const history = options.history ?? 'push'
    const reload = options.reload ?? false
    const setQuery = nav.setQuery

    const setValue = useCallback(
        (next: QueryPatchValue): void => {
            void setQuery({ [key]: next }, { history, reload })
        },
        [setQuery, key, history, reload],
    )

    return [value, setValue]
}
