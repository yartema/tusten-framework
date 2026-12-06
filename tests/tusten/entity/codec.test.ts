import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
    DataSet,
    Memory,
    Query,
    Record,
    RecordSet,
    assertLiveState,
    defineFunction,
    defineRecord,
    isMemory,
    isQuery,
    isRecord,
    isRecordSet,
    isService,
    restoreFromPlain,
    reviveValue,
    serializeValue,
    toPlainValue,
} from '../../../packages/tusten/src/entity'
import { clearFunctionRegistry } from '../../../packages/tusten/src/entity/functions'
import { clearEntityRegistry } from '../../../packages/tusten/src/entity/registry'
import { Service } from '../../../packages/tusten/src/client/rpc/Service'
import { TustenError } from '../../../packages/tusten/src/core/errors'
import type { WireRecord, WireRecordSet } from '../../../packages/tusten/src/entity/wire'

interface UserData {
    id: number
    name: string
}

class User extends Record<UserData> {
    static readonly entityName = 'CodecUser'

    protected readonly _keyProperty = 'id'
}

/**
 * @returns wire-запись пользователя.
 */
function userWire(): WireRecord {
    return {
        _type: 'record',
        _entity: 'CodecUser',
        d: [1, 'John'],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'name', t: 'Строка' },
        ],
    }
}

/**
 * @returns wire-коллекция пользователей.
 */
function usersWire(): WireRecordSet {
    return {
        _type: 'recordset',
        _record: 'CodecUser',
        d: [
            [1, 'John'],
            [2, 'Jane'],
        ],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'name', t: 'Строка' },
        ],
        meta: { total: 2 },
    }
}

describe('entity/codec', () => {
    beforeEach(() => {
        clearEntityRegistry()
        clearFunctionRegistry()
        defineRecord(User)
    })

    afterEach(() => {
        clearEntityRegistry()
        clearFunctionRegistry()
    })

    describe('serializeValue', () => {
        it('live Record → wire', () => {
            const record = new User({ rawData: { id: 1, name: 'John' } })
            const wire = serializeValue(record) as WireRecord
            expect(wire).toEqual(record.toJSON())
            expect(wire._type).toBe('record')
            expect(wire.d).toEqual([1, 'John'])
        })

        it('live RecordSet → wire', () => {
            const set = new RecordSet<UserData>({
                record: User,
                rawData: [{ id: 1, name: 'John' }],
                meta: { total: 1 },
            })
            const wire = serializeValue(set) as WireRecordSet
            expect(wire._type).toBe('recordset')
            expect(wire._record).toBe('CodecUser')
            expect(wire.d).toEqual([[1, 'John']])
        })

        it('Query → _type: query', () => {
            const wire = serializeValue(new Query().eq('name', 'John')) as { _type: string }
            expect(wire._type).toBe('query')
        })

        it('Memory → _type: memory', () => {
            const memory = new Memory<UserData>({ record: User, data: [{ id: 1, name: 'John' }] })
            const wire = serializeValue(memory) as { _type: string }
            expect(wire._type).toBe('memory')
        })

        it('зарегистрированная функция → marker', () => {
            const fn = defineFunction('Codec/format', (value: number) => `${value} ₽`)
            expect(serializeValue(fn)).toEqual({ _type: 'function', name: 'Codec/format' })
        })

        it('незарегистрированная функция → TustenError с путём', () => {
            expect(() => serializeValue({ format: () => 1 }, '$state')).toThrow(/state.*format|format.*\$state/)
        })

        it('DataSet → TustenError', () => {
            expect(() => serializeValue(new DataSet({ rawData: [] }))).toThrow(TustenError)
            expect(() => serializeValue(new DataSet({ rawData: [] }))).toThrow(/DataSet/)
        })

        it('Map/Set и вложенные сущности сериализуются рекурсивно', () => {
            const record = new User({ rawData: { id: 1, name: 'John' } })
            const value = { record, tags: new Set(['a']), map: new Map([['k', record]]) }
            const plain = serializeValue(value) as {
                record: WireRecord
                tags: Set<string>
                map: Map<string, WireRecord>
            }
            expect(plain.record._type).toBe('record')
            expect([...plain.tags]).toEqual(['a'])
            expect(plain.map.get('k')?._type).toBe('record')
        })
    })

    describe('reviveValue / restoreFromPlain', () => {
        it('wire Record → live с классом из реестра', () => {
            const record = reviveValue(userWire())
            expect(isRecord(record)).toBe(true)
            expect((record as User).get('name')).toBe('John')
        })

        it('wire RecordSet → live', () => {
            const set = reviveValue(usersWire())
            expect(isRecordSet(set)).toBe(true)
            expect((set as RecordSet<UserData>).getCount()).toBe(2)
        })

        it('Query marker → live Query', () => {
            const query = reviveValue(new Query().eq('name', 'John').limit(5).toJSON())
            expect(isQuery(query)).toBe(true)
            expect((query as Query).getWhere()).toEqual({ field: 'name', op: 'eq', value: 'John' })
        })

        it('Memory marker → live Memory', () => {
            const source = new Memory<UserData>({ record: User, data: [{ id: 1, name: 'John' }] })
            const memory = reviveValue(serializeValue(source))
            expect(isMemory(memory)).toBe(true)
            expect((memory as Memory<UserData>).getData()).toHaveLength(1)
        })

        it('Service marker → live Service', () => {
            const source = new Service({ endpoint: 'Users', keyProperty: 'userId' })
            const service = reviveValue(serializeValue(source))
            expect(isService(service)).toBe(true)
            expect((service as Service).getKeyProperty()).toBe('userId')
        })

        it('function marker → зарегистрированная функция', () => {
            const fn = (value: number) => `${value} ₽`
            defineFunction('Codec/format', fn)
            const revived = reviveValue({ _type: 'function', name: 'Codec/format' })
            expect(revived).toBe(fn)
        })

        it('live-значения проходят как есть', () => {
            const record = new User({ rawData: { id: 1, name: 'John' } })
            expect(restoreFromPlain(record)).toBe(record)
        })

        it('DataSet marker → TustenError', () => {
            expect(() => reviveValue({ _type: 'dataset', rawData: {} })).toThrow(/DataSet/)
        })
    })

    describe('toPlainValue', () => {
        it('Record → getRawData', () => {
            const record = new User({ rawData: { id: 1, name: 'John' } })
            expect(toPlainValue(record)).toEqual({ id: 1, name: 'John' })
        })

        it('wire RecordSet → массив plain-записей', () => {
            expect(toPlainValue(usersWire())).toEqual([
                { id: 1, name: 'John' },
                { id: 2, name: 'Jane' },
            ])
        })

        it('Query → toParams', () => {
            expect(toPlainValue(new Query().eq('name', 'John'))).toMatchObject({
                filter: { field: 'name', op: 'eq', value: 'John' },
                orderBy: [],
                offset: 0,
            })
        })

        it('Memory → options', () => {
            const memory = new Memory<UserData>({ record: User, data: [{ id: 1, name: 'John' }] })
            const plain = toPlainValue(memory) as { record?: string }
            expect(plain.record).toBe('CodecUser')
        })
    })

    describe('assertLiveState', () => {
        it('DataSet — всегда ошибка с подсказкой getAll/getRow', () => {
            expect(() => assertLiveState(new DataSet({ rawData: [] }))).toThrow(/getAll\(\).*getRow\(\)/)
            expect(() => assertLiveState({ nested: new DataSet({ rawData: [] }) })).toThrow(/DataSet/)
        })

        it('сырой wire в hydrate — ошибка', () => {
            expect(() => assertLiveState(userWire())).toThrow(/сырые wire/)
            expect(() => assertLiveState({ row: usersWire() })).toThrow(/сырые wire/)
        })

        it('сырой wire в hydrateFromState — допустим (restoreFromPlain оживит его)', () => {
            expect(() => assertLiveState(userWire(), 'hydrateFromState')).not.toThrow()
        })

        it('live Record/RecordSet/Query/Memory — допустимы', () => {
            const record = new User({ rawData: { id: 1, name: 'John' } })
            const set = new RecordSet<UserData>({ record: User })
            expect(() =>
                assertLiveState({ record, set, query: new Query(), memory: new Memory({ data: [] }) }),
            ).not.toThrow()
        })
    })
})
