/**
 * Подписка на live-коллекцию слайса.
 *
 * @module client/hooks/useRecordSet
 */

import { useCallback, useSyncExternalStore } from 'react'
import { isRecordSet } from '../../entity/guards'
import type { RecordSet } from '../../entity/record-set'
import type { AnyRecord } from '../../entity/wire'
import type { AbstractSlice } from '../slices/AbstractSlice'
import { useSliceInternal } from './useSliceInternal'

/**
 * Возвращает live-`RecordSet` из state слайса и ререндерит на мутации.
 *
 * Ререндер приходит и на `add`/`remove`/`setItems`, и на
 * `records.at(0).set(...)` — коллекция прокидывает notify дочерних записей.
 * Ожидает, что `slice.state` — ровно `RecordSet` (как у `ListSlice`).
 *
 * @param key имя слайса.
 * @returns live-коллекция или `undefined`.
 * @template T форма plain-данных записи.
 */
export function useRecordSet<T extends object = AnyRecord>(key: string): RecordSet<T> | undefined {
    const slice = useSliceInternal<AbstractSlice<RecordSet<T> | null | undefined>>(key)
    const state = slice?.state
    const recordSet = isRecordSet(state) ? (state as RecordSet<T>) : undefined

    const subscribe = useCallback(
        (listener: () => void) => {
            if (!recordSet) return () => {}
            return recordSet.subscribe(listener)
        },
        [recordSet],
    )

    const getSnapshot = useCallback(() => (recordSet ? recordSet.getVersion() : 0), [recordSet])

    useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

    return recordSet
}
