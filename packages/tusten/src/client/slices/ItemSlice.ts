/**
 * Готовый слайс для одной записи.
 *
 * `loadData` возвращает `DataSet` (или `Record`/plain), а `_initState`
 * кладёт в state live-`Record` или `null`. `DataSet` — транспорт и в state
 * не попадает.
 *
 * @module client/slices/ItemSlice
 */

import { DataSet } from '../../entity/data-set'
import { isDataSet, isRecord } from '../../entity/guards'
import { Record } from '../../entity/record'
import type { AnyRecord } from '../../entity/wire'
import { Slice } from './Slice'

/**
 * Слайс-запись.
 *
 * @example
 * ```ts
 * export class UserItemSlice extends ItemSlice<UserData> {}
 * ```
 *
 * @template T форма plain-данных записи.
 */
export class ItemSlice<T extends object = AnyRecord> extends Slice<Record<T> | null> {
    /**
     * Начальное состояние — записи нет.
     *
     * @returns `null`.
     */
    protected override _getInitialState(): Record<T> | null {
        return null
    }

    /**
     * Достаёт live-запись из результата `loadData`.
     *
     * @param result `DataSet`, live-`Record` или plain-ответ.
     * @returns live-запись или `null`.
     */
    protected override _initState(result: unknown): Record<T> | null {
        if (isDataSet(result)) return result.getRow<T>() ?? null
        if (isRecord(result)) return result as unknown as Record<T>
        if (Record.isWire(result)) return Record.fromWire<T>(result)
        return new DataSet({ rawData: result }).getRow<T>() ?? null
    }
}
