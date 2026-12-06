/**
 * Готовый слайс для списка записей.
 *
 * `loadData` возвращает `DataSet` (или `RecordSet`/plain), а `_initState`
 * кладёт в state live-`RecordSet`. `DataSet` — транспорт и в state не
 * попадает.
 *
 * @module client/slices/ListSlice
 */

import { DataSet } from '../../entity/data-set'
import { isDataSet, isRecordSet } from '../../entity/guards'
import { RecordSet } from '../../entity/record-set'
import type { AnyRecord } from '../../entity/wire'
import { Slice } from './Slice'

/**
 * Слайс-коллекция.
 *
 * @example
 * ```ts
 * export class UserListSlice extends ListSlice<UserData> {}
 * ```
 *
 * @template T форма plain-данных записи.
 */
export class ListSlice<T extends object = AnyRecord> extends Slice<RecordSet<T>> {
    /**
     * Пустая коллекция — начальное состояние без загруженных данных.
     *
     * @returns пустой `RecordSet`.
     */
    protected override _getInitialState(): RecordSet<T> {
        return new RecordSet<T>()
    }

    /**
     * Достаёт live-коллекцию из результата `loadData`.
     *
     * @param result `DataSet`, live-`RecordSet` или plain-ответ.
     * @returns live-коллекция (никогда не `undefined`).
     */
    protected override _initState(result: unknown): RecordSet<T> {
        if (isDataSet(result)) return result.getAll<T>()
        if (isRecordSet(result)) return result as unknown as RecordSet<T>
        return new DataSet({ rawData: result }).getAll<T>()
    }
}
