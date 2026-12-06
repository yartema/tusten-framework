import { beforeEach, describe, expect, it } from 'vitest'
import { DataSet, Record, RecordSet, defineRecord } from '../../../packages/tusten/src/entity'
import type { WireRecord, WireRecordSet } from '../../../packages/tusten/src/entity'
import { clearEntityRegistry } from '../../../packages/tusten/src/entity/registry'
import * as core from '../../../packages/tusten/src/index'

interface UserData {
    id: number
    firstName: string
    lastName: string
}

class User extends Record<UserData> {
    static readonly entityName = 'TestDataSetUser'

    protected readonly _keyProperty = 'id'
}

class UserSet extends RecordSet<UserData> {}

/**
 * Свежий wire на каждый тест: `DataSet` — транспорт, но его live-результат
 * использует wire по ссылке.
 *
 * @returns wire-коллекция пользователей.
 */
function makeUsersWire(): WireRecordSet {
    return {
        _type: 'recordset',
        _record: 'TestDataSetUser',
        d: [
            [1, 'John', 'Smith'],
            [2, 'Jane', 'Doe'],
        ],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'firstName', t: 'Строка' },
            { n: 'lastName', t: 'Строка' },
        ],
        meta: { total: 5, more: true },
    }
}

/**
 * @returns wire-запись пользователя.
 */
function makeUserWire(): WireRecord {
    return {
        _type: 'record',
        _entity: 'TestDataSetUser',
        d: [1, 'John', 'Smith'],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'firstName', t: 'Строка' },
            { n: 'lastName', t: 'Строка' },
        ],
    }
}

beforeEach(() => {
    clearEntityRegistry()
    defineRecord(User)
})

describe('entity/DataSet: wire-ответы', () => {
    it('wire-recordset: getAll/getRow/getScalar/getMetaData/getPlain/toJSON', () => {
        const wire = makeUsersWire()
        const data = new DataSet({
            rawData: wire,
            record: User,
            keyProperty: 'id',
        })

        expect(data.isWire()).toBe(true)
        expect(data.getRawData()).toBe(wire)
        expect(data.getAll()).toBeInstanceOf(RecordSet)
        expect(data.getAll().getItems()).toEqual([
            { id: 1, firstName: 'John', lastName: 'Smith' },
            { id: 2, firstName: 'Jane', lastName: 'Doe' },
        ])
        expect(data.getAll().getCount()).toBe(5)
        expect(data.getRow()).toBeInstanceOf(Record)
        expect(data.getRow()?.get('firstName')).toBe('John')
        expect(data.getScalar('total')).toBe(5)
        expect(data.getScalar('more')).toBe(true)
        expect(data.getScalar('missing' as never)).toBeUndefined()
        expect(data.getMetaData()).toEqual({ total: 5, more: true })
        expect(data.getPlain()).toEqual([
            { id: 1, firstName: 'John', lastName: 'Smith' },
            { id: 2, firstName: 'Jane', lastName: 'Doe' },
        ])
        expect(data.toJSON()).toBe(wire)
        expect(data.toWire()).toBe(wire)
    })

    it('wire-record: getAll пустой, getRow — запись', () => {
        const wire = makeUserWire()
        const data = new DataSet({ rawData: wire, record: User, keyProperty: 'id' })

        expect(data.isWire()).toBe(true)
        expect(data.getAll().getItems()).toEqual([])
        expect(data.getRow()?.get('lastName')).toBe('Smith')
        expect(data.getRow()?.getKey()).toBe(1)
        expect(data.getScalar('total')).toBeUndefined()
        expect(data.getMetaData()).toBeUndefined()
        expect(data.getPlain()).toEqual({ id: 1, firstName: 'John', lastName: 'Smith' })
        expect(data.toJSON()).toBe(wire)
    })

    it('live RecordSet/Record используются как есть', () => {
        const set = new RecordSet<UserData>({
            record: User,
            keyProperty: 'id',
            rawData: [{ id: 1, firstName: 'John', lastName: 'Smith' }],
            meta: { total: 1 },
        })
        const fromSet = new DataSet({ rawData: set })

        expect(fromSet.getAll()).toBe(set)
        expect(fromSet.getRow()).toBe(set.at(0))
        expect(fromSet.getScalar('total')).toBe(1)
        expect(fromSet.getMetaData()).toEqual({ total: 1 })
        expect(fromSet.toJSON()).toBe(set.toJSON())

        const user = set.at(0)!
        const fromRecord = new DataSet({ rawData: user })
        expect(fromRecord.getRow()).toBe(user)
        expect(fromRecord.getAll().getItems()).toEqual([])
        expect(fromRecord.getScalar('id')).toBeUndefined()
        expect(fromRecord.toJSON()).toBe(user.toJSON())
    })
})

describe('entity/DataSet: plain-ответы', () => {
    it('plain-массив в корне', () => {
        const raw = [
            { id: 1, firstName: 'John', lastName: 'Smith' },
            { id: 2, firstName: 'Jane', lastName: 'Doe' },
        ]
        const data = new DataSet<UserData[]>({ rawData: raw, keyProperty: 'id' })

        expect(data.isWire()).toBe(false)
        expect(data.getRawData()).toBe(raw)
        expect(data.getAll().getItems()).toEqual(raw)
        expect(data.getRow()?.get('firstName')).toBe('John')
        expect(data.getScalar('length' as never)).toBe(2)
        expect(data.getMetaData()).toBeUndefined()
        expect(data.getPlain()).toEqual(raw)
        expect(data.toJSON()).toBe(raw)
    })

    it('plain { items, total } в корне', () => {
        const raw = {
            items: [
                { id: 1, firstName: 'John', lastName: 'Smith' },
                { id: 2, firstName: 'Jane', lastName: 'Doe' },
            ],
            total: 12,
            meta: { more: true },
        }
        const data = new DataSet<typeof raw>({ rawData: raw, record: User, keyProperty: 'id' })

        expect(data.getAll().getItems()).toEqual(raw.items)
        expect(data.getAll().getCount()).toBe(12)
        expect(data.getRow()).toBeUndefined()
        expect(data.getScalar('total')).toBe(12)
        expect(data.getScalar('meta')).toBe(raw.meta)
        expect(data.getMetaData()).toEqual({ total: 12, more: true })
        expect(data.getPlain()).toEqual(raw)
    })

    it('plain { total, more } без meta', () => {
        const data = new DataSet<{ items: unknown[]; total: number; more: boolean }>({
            rawData: { items: [], total: 0, more: false },
        })

        expect(data.getMetaData()).toEqual({ total: 0, more: false })
        expect(data.getAll().getCount()).toBe(0)
    })

    it('plain { item } в корне', () => {
        const user = { id: 1, firstName: 'John', lastName: 'Smith' }
        const data = new DataSet<{ item: typeof user }>({
            rawData: { item: user },
            record: User,
            keyProperty: 'id',
        })

        expect(data.getAll().getItems()).toEqual([])
        expect(data.getRow()?.get('firstName')).toBe('John')
        expect(data.getRow()).toBeInstanceOf(User)
        expect(data.getPlain()).toEqual({ item: user })
    })

    it('property переопределяет items/item', () => {
        const raw = {
            users: [{ id: 1, firstName: 'John', lastName: 'Smith' }],
            current: { id: 2, firstName: 'Jane', lastName: 'Doe' },
        }
        const data = new DataSet<typeof raw>({
            rawData: raw,
            record: User,
            keyProperty: 'id',
        })

        expect(data.getAll('users').getItems()).toEqual(raw.users)
        expect(data.getRow('current')?.get('firstName')).toBe('Jane')
        expect(data.getAll('missing').getItems()).toEqual([])
        expect(data.getRow('missing')).toBeUndefined()
    })

    it('вложенный { items: { items, meta } }', () => {
        const raw = {
            data: {
                items: [{ id: 1, firstName: 'John', lastName: 'Smith' }],
                meta: { total: 3 },
            },
        }
        const data = new DataSet<typeof raw>({ rawData: raw, keyProperty: 'id' })

        expect(data.getAll('data').getItems()).toEqual(raw.data.items)
        expect(data.getAll('data').getCount()).toBe(3)
    })

    it('нет данных — пустой RecordSet, а не undefined', () => {
        const data = new DataSet({ rawData: 42, keyProperty: 'id', record: User })
        const set = data.getAll()

        expect(set).toBeInstanceOf(RecordSet)
        expect(set.getItems()).toEqual([])
        expect(set.getKeyProperty()).toBe('id')
        expect(data.getRow()).toBeUndefined()
        expect(data.getScalar('x' as never)).toBeUndefined()
        expect(data.getMetaData()).toBeUndefined()
    })

    it('plain-контейнер с live/wire внутри нормализуется в getPlain', () => {
        const user = new User({ rawData: { id: 1, firstName: 'John', lastName: 'Smith' } })
        const data = new DataSet({
            rawData: { item: user, set: makeUsersWire(), nested: { list: [{ id: 2 }] } },
        })

        expect(data.getPlain()).toEqual({
            item: { id: 1, firstName: 'John', lastName: 'Smith' },
            set: [
                { id: 1, firstName: 'John', lastName: 'Smith' },
                { id: 2, firstName: 'Jane', lastName: 'Doe' },
            ],
            nested: { list: [{ id: 2 }] },
        })
    })
})

describe('entity/DataSet: настройки', () => {
    it('getRecordType/getListModule/getKeyProperty/getMetaProperty', () => {
        const data = new DataSet({
            rawData: {},
            record: User,
            listModule: UserSet,
            keyProperty: 'id',
            itemsProperty: 'rows',
            metaProperty: 'info',
        })

        expect(data.getRecordType()).toBe(User)
        expect(data.getListModule()).toBe(UserSet)
        expect(data.getKeyProperty()).toBe('id')
        expect(data.getMetaProperty()).toBe('info')
        expect(data.getAll()).toBeInstanceOf(UserSet)
    })

    it('keyProperty из прототипа record', () => {
        const data = new DataSet({ rawData: {}, record: User })
        expect(data.getKeyProperty()).toBe('id')
    })

    it('базовые классы по умолчанию', () => {
        const data = new DataSet()
        expect(data.getRecordType()).toBe(Record)
        expect(data.getListModule()).toBe(RecordSet)
        expect(data.getKeyProperty()).toBe('')
        expect(data.getMetaProperty()).toBe('meta')
    })

    it('getAll использует record и keyProperty для plain-строк', () => {
        const data = new DataSet<UserData>({
            rawData: [{ id: 1, firstName: 'John', lastName: 'Smith' }],
            record: User,
            keyProperty: 'id',
        })

        const user = data.getAll<UserData>().at(0)
        expect(user).toBeInstanceOf(User)
        expect(user?.getKey()).toBe(1)
    })

    it('getRow с массивом возвращает первую запись и не падает на пустом', () => {
        const data = new DataSet<UserData>({
            rawData: { item: [{ id: 1, firstName: 'John', lastName: 'Smith' }] },
            keyProperty: 'id',
        })
        expect(data.getRow()?.get('id')).toBe(1)

        const empty = new DataSet({ rawData: { item: [] } })
        expect(empty.getRow()).toBeUndefined()
    })

    it('getRow не бросает на некорректном item', () => {
        expect(new DataSet({ rawData: { item: 'nope' } }).getRow()).toBeUndefined()
        expect(new DataSet({ rawData: { item: 1 } }).getRow()).toBeUndefined()
    })
})

describe('entity/DataSet: бренд и публичный API', () => {
    it('isDataSet работает для live и не работает для wire', () => {
        const data = new DataSet({ rawData: {} })
        expect(core.isDataSet(data)).toBe(true)
        expect(core.isDataSet(data.toJSON())).toBe(false)
        expect(core.isDataSet({})).toBe(false)
        expect(core.isRecord(data)).toBe(false)
        expect(core.isRecordSet(data)).toBe(false)
        expect(core.isQuery(data)).toBe(false)
    })

    it('DataSet экспортируется из @tusten/core', () => {
        expect('DataSet' in core).toBe(true)
        expect(new core.DataSet({ rawData: [{ id: 1 }] }).getAll().getItems()).toEqual([{ id: 1 }])
    })
})
