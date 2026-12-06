import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AbstractSlice } from '../../../../packages/tusten/src/client/slices/AbstractSlice'
import { Slice } from '../../../../packages/tusten/src/client/slices/Slice'
import { ListSlice } from '../../../../packages/tusten/src/client/slices/ListSlice'
import { ItemSlice } from '../../../../packages/tusten/src/client/slices/ItemSlice'
import {
    DataSet,
    Record,
    RecordSet,
    defineFunction,
    defineRecord,
    isRecord,
    isRecordSet,
} from '../../../../packages/tusten/src/entity'
import { clearFunctionRegistry } from '../../../../packages/tusten/src/entity/functions'
import { clearEntityRegistry } from '../../../../packages/tusten/src/entity/registry'
import type { WireRecord, WireRecordSet } from '../../../../packages/tusten/src/entity/wire'

interface UserData {
    id: number
    name: string
}

class User extends Record<UserData> {
    static readonly entityName = 'SliceUser'

    protected readonly _keyProperty = 'id'
}

/**
 * @returns wire-запись.
 */
function userWire(): WireRecord {
    return {
        _type: 'record',
        _entity: 'SliceUser',
        d: [1, 'John'],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'name', t: 'Строка' },
        ],
    }
}

/**
 * @returns wire-коллекция.
 */
function usersWire(): WireRecordSet {
    return {
        _type: 'recordset',
        _record: 'SliceUser',
        d: [[1, 'John']],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'name', t: 'Строка' },
        ],
        meta: { total: 1 },
    }
}

/** Слайс с учётом вызовов `_initState`. */
class CountingSlice extends AbstractSlice<{ value: number; calls: number }> {
    calls = 0

    protected override _initState(result: unknown): { value: number; calls: number } {
        this.calls += 1
        return { value: result as number, calls: this.calls }
    }
}

/** Слайс с начальным состоянием. */
class InitialSlice extends Slice<number> {
    protected override _getInitialState(): number {
        return 5
    }
}

describe('Slice: hydrate vs hydrateFromState', () => {
    beforeEach(() => {
        clearEntityRegistry()
        clearFunctionRegistry()
        defineRecord(User)
    })

    afterEach(() => {
        clearEntityRegistry()
        clearFunctionRegistry()
    })

    it('hydrate вызывает _initState', () => {
        const slice = new CountingSlice()
        slice.hydrate(7)
        expect(slice.state).toEqual({ value: 7, calls: 1 })
    })

    it('hydrateFromState НЕ вызывает _initState', () => {
        const slice = new CountingSlice()
        slice.hydrateFromState({ value: 42, calls: 99 })
        expect(slice.state).toEqual({ value: 42, calls: 99 })
        expect(slice.calls).toBe(0)
    })

    it('hydrateFromState без state использует _getInitialState', () => {
        const slice = new InitialSlice()
        slice.hydrateFromState(undefined)
        expect(slice.state).toBe(5)
    })

    it('hydrateFromState восстанавливает live Record из wire', () => {
        const slice = new Slice<Record<UserData> | null>()
        slice.hydrateFromState(userWire())
        expect(isRecord(slice.state)).toBe(true)
        expect((slice.state as Record<UserData>).getRawData()).toEqual({ id: 1, name: 'John' })
    })

    it('hydrateFromState восстанавливает функцию из реестра', () => {
        const format = (value: number): string => `${value} ₽`
        defineFunction('Slice/format', format)
        const slice = new Slice<{ format: typeof format }>()
        slice.hydrateFromState({ format: { _type: 'function', name: 'Slice/format' } })
        expect(slice.state.format).toBe(format)
    })

    it('getPlain отдаёт wire для Record', () => {
        const slice = new Slice<Record<UserData>>()
        const record = new User({ wire: userWire() })
        slice.hydrate(record)
        expect(slice.getPlain()).toEqual(record.toJSON())
    })

    it('getVersion растёт на hydrate и setState', () => {
        const slice = new Slice<number>()
        expect(slice.getVersion()).toBe(0)
        slice.hydrate(1)
        expect(slice.getVersion()).toBe(1)
        slice.setState(2)
        expect(slice.getVersion()).toBe(2)
    })

    it('DataSet в state — TustenError с подсказкой', () => {
        const slice = new Slice<unknown>()
        expect(() => slice.hydrate(new DataSet({ rawData: [] }))).toThrow(/getAll\(\).*getRow\(\)/)
    })

    it('сырой wire в state после _initState — TustenError', () => {
        const slice = new Slice<unknown>()
        expect(() => slice.hydrate(usersWire())).toThrow(/сырые wire/)
    })

    it('повторный hydrateFromState — ошибка', () => {
        const slice = new Slice<number>()
        slice.hydrateFromState(1)
        expect(() => slice.hydrateFromState(2)).toThrow(/hydrate.*уже вызывался/)
    })
})

describe('ListSlice / ItemSlice', () => {
    beforeEach(() => {
        clearEntityRegistry()
        clearFunctionRegistry()
        defineRecord(User)
    })

    afterEach(() => {
        clearEntityRegistry()
        clearFunctionRegistry()
    })

    it('ListSlice.hydrate кладёт live RecordSet из DataSet', () => {
        const set = new RecordSet<UserData>({ record: User, rawData: [{ id: 1, name: 'John' }] })
        const slice = new ListSlice<UserData>()
        slice.hydrate(new DataSet({ rawData: set }))

        expect(isRecordSet(slice.state)).toBe(true)
        expect(slice.state.getItems()).toEqual([{ id: 1, name: 'John' }])
    })

    it('ListSlice без данных — пустой RecordSet', () => {
        const slice = new ListSlice<UserData>()
        slice.hydrate(new DataSet({ rawData: {} }))
        expect(slice.state.getCount()).toBe(0)
    })

    it('ListSlice.getPlain — wire recordset', () => {
        const slice = new ListSlice<UserData>()
        slice.hydrate(new DataSet({ rawData: usersWire(), isWire: true }))
        expect(slice.getPlain()).toMatchObject({ _type: 'recordset', _record: 'SliceUser' })
    })

    it('ItemSlice.hydrate кладёт live Record из DataSet', () => {
        const slice = new ItemSlice<UserData>()
        slice.hydrate(new DataSet({ rawData: { item: { id: 1, name: 'John' } } }))

        expect(isRecord(slice.state)).toBe(true)
        expect(slice.state?.getRawData()).toEqual({ id: 1, name: 'John' })
    })

    it('ItemSlice без записи — null', () => {
        const slice = new ItemSlice<UserData>()
        slice.hydrate(new DataSet({ rawData: {} }))
        expect(slice.state).toBeNull()
    })

    it('ItemSlice.getPlain — wire record', () => {
        const slice = new ItemSlice<UserData>()
        slice.hydrate(new DataSet({ rawData: userWire(), isWire: true }))
        expect(slice.getPlain()).toMatchObject({ _type: 'record', _entity: 'SliceUser' })
    })
})
