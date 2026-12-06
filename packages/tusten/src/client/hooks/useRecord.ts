/**
 * Подписка на live-запись слайса.
 *
 * @module client/hooks/useRecord
 */

import { useCallback, useSyncExternalStore } from 'react'
import { isRecord } from '../../entity/guards'
import type { Record } from '../../entity/record'
import type { AnyRecord } from '../../entity/wire'
import type { AbstractSlice } from '../slices/AbstractSlice'
import { useSliceInternal } from './useSliceInternal'

/**
 * Возвращает live-`Record` из state слайса и ререндерит на его мутации.
 *
 * Ожидает, что `slice.state` — ровно `Record` (как у `ItemSlice`). Для
 * смешанного state используйте `useSlice` и доставайте запись вручную.
 *
 * @param key имя слайса.
 * @returns live-запись или `undefined`.
 * @template T форма plain-данных записи.
 */
export function useRecord<T extends object = AnyRecord>(key: string): Record<T> | undefined {
    const slice = useSliceInternal<AbstractSlice<Record<T> | null | undefined>>(key)
    const state = slice?.state
    const record = isRecord(state) ? (state as Record<T>) : undefined

    const subscribe = useCallback(
        (listener: () => void) => {
            if (!record) return () => {}
            return record.subscribe(listener)
        },
        [record],
    )

    const getSnapshot = useCallback(() => (record ? record.getVersion() : 0), [record])

    useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

    return record
}
