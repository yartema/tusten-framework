import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Record, RecordSet, createField, defineRecord } from '../../../packages/tusten/src/entity'
import type { AnyRecord, WireRecordSet } from '../../../packages/tusten/src/entity'
import { clearEntityRegistry } from '../../../packages/tusten/src/entity/registry'
import { TustenError } from '../../../packages/tusten/src/core/errors'
import * as core from '../../../packages/tusten/src/index'

interface UserData {
    id: number
    firstName: string
    lastName: string
    age?: number
    joinedAt?: Date
}

class User extends Record<UserData> {
    static readonly entityName = 'TestSetUser'

    protected readonly _keyProperty = 'id'
}

/**
 * Свежий wire на каждый тест: `RecordSet` использует переданный wire
 * по ссылке, поэтому общий объект протёк бы между тестами.
 *
 * @returns wire-коллекция пользователей.
 */
function makeUsersWire(): WireRecordSet {
    return {
        _type: 'recordset',
        _record: 'TestSetUser',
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

beforeEach(() => {
    clearEntityRegistry()
    defineRecord(User)
})

describe('entity/RecordSet: wire и plain-данные', () => {
    it('строит wire из plain-массива с auto-schema', () => {
        const set = new RecordSet<UserData>({
            record: User,
            keyProperty: 'id',
            rawData: [
                { id: 1, firstName: 'John', lastName: 'Smith' },
                { id: 2, firstName: 'Jane', lastName: 'Doe' },
            ],
            meta: { total: 10 },
        })

        expect(set.getItems()).toEqual([
            { id: 1, firstName: 'John', lastName: 'Smith' },
            { id: 2, firstName: 'Jane', lastName: 'Doe' },
        ])
        expect(set.getRawData()).toEqual(set.getItems())
        expect(set.getCount()).toBe(10)
        expect(set.getMetaData()).toEqual({ total: 10 })
        expect(set.getFields().map((field) => field.getName())).toEqual(['id', 'firstName', 'lastName'])
        expect(set.toJSON()._type).toBe('recordset')
        expect(set.toJSON()._record).toBe('TestSetUser')
        expect(set.toJSON().s.map((schema) => schema.n)).toEqual(['id', 'firstName', 'lastName'])
    })

    it('wire используется по ссылке, toJSON/toWire — тот же объект', () => {
        const wire = makeUsersWire()
        const set = new RecordSet({ wire })
        expect(set.toJSON()).toBe(wire)
        expect(set.toJSON()).toBe(set.toWire())
        expect(set.getCount()).toBe(5)
    })

    it('plain-дата сериализуется в wire и восстанавливается как Date', () => {
        const joinedAt = new Date('2024-05-06T07:08:09.000Z')
        const set = new RecordSet<UserData>({
            record: User,
            rawData: [{ id: 1, firstName: 'John', lastName: 'Smith', joinedAt }],
        })

        expect(set.toJSON().d[0][3]).toBe('2024-05-06T07:08:09.000Z')
        expect(set.getItems()[0].joinedAt).toEqual(joinedAt)
    })

    it('явная схема fields задаёт порядок, остальные поля — auto-schema', () => {
        const fields = [createField({ n: 'id', t: 'Число целое' })]
        const set = new RecordSet<UserData>({
            rawData: [{ firstName: 'John', id: 1 }],
            fields,
        })

        expect(set.getFields().map((field) => field.getName())).toEqual(['id', 'firstName'])
        expect(set.getItems()).toEqual([{ id: 1, firstName: 'John' }])
    })

    it('принимает live-записи и сохраняет instance-state', () => {
        const user = new User({ rawData: { id: 1, firstName: 'John', lastName: 'Smith' } })
        user._setInstanceState({ selected: true })

        const set = new RecordSet<UserData>({ record: User, rawData: [user] })
        expect(set.getItems()).toEqual([{ id: 1, firstName: 'John', lastName: 'Smith' }])
        expect(set.toJSON().i).toEqual({ '0': { selected: true } })
    })

    it('конструктор с некорректным wire/rawData бросает TustenError', () => {
        expect(() => new RecordSet({ wire: {} as WireRecordSet })).toThrow(TustenError)
        expect(() => new RecordSet({ rawData: {} as unknown[] })).toThrow(TustenError)
    })
})

describe('entity/RecordSet: доступ к записям', () => {
    it('at кеширует запись и проверяет границы', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        const first = set.at(0)

        expect(first).toBeInstanceOf(User)
        expect(set.at(0)).toBe(first)
        expect(set.at(-1)).toBeUndefined()
        expect(set.at(2)).toBeUndefined()
        expect(set.at(1)?.getKey()).toBe(2)
    })

    it('getAll создаёт записи для всех строк', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        const all = set.getAll()

        expect(all).toHaveLength(2)
        expect(all[0]).toBeInstanceOf(User)
        expect(all.map((record) => record.getKey())).toEqual([1, 2])
    })

    it('getRecordById ищет по ключу без создания всех записей', () => {
        const set = new RecordSet({ wire: makeUsersWire() })

        expect(set.getRecordById(2)).toBe(set.at(1))
        expect(set.getRecordById(99)).toBeUndefined()
        expect(set.getKeyProperty()).toBe('id')
    })

    it('keyProperty: схема id/Id и опция конструктора', () => {
        const upper = new RecordSet({
            wire: { _type: 'recordset', d: [[1]], s: [{ n: 'Id', t: 'Число целое' }] },
        })
        expect(upper.getKeyProperty()).toBe('Id')

        const explicit = new RecordSet({
            wire: makeUsersWire(),
            keyProperty: 'firstName',
        })
        expect(explicit.getKeyProperty()).toBe('firstName')
        expect(explicit.getRecordById('Jane')?.get('id')).toBe(2)
    })

    it('map/filter/sort не ломают wire-порядок', () => {
        const set = new RecordSet({ wire: makeUsersWire() })

        expect(set.map((record) => record.get('firstName'))).toEqual(['John', 'Jane'])
        expect(set.filter((record) => record.get('firstName') === 'Jane')).toHaveLength(1)
        expect(set.sort((a, b) => Number(b.get('id')) - Number(a.get('id'))).map((record) => record.get('id'))).toEqual(
            [2, 1],
        )
        expect(set.at(0)?.get('id')).toBe(1)
    })
})

describe('entity/RecordSet: each и пагинация', () => {
    it('each идёт по загруженным строкам, а не по meta.total', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        const seen: Array<[unknown, number]> = []

        set.each((record, index) => seen.push([record.getKey(), index]))
        expect(seen).toEqual([
            [1, 0],
            [2, 1],
        ])
        expect(set.getCount()).toBe(5)
    })

    it('each фильтрует по RecordState, index считается среди подходящих', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        set.at(1)?.delete()

        const seen: Array<[unknown, number]> = []
        set.each((record, index) => seen.push([record.getKey(), index]), 'clean')
        expect(seen).toEqual([[1, 0]])

        const deleted: unknown[] = []
        set.each((record) => deleted.push(record.getKey()), 'deleted')
        expect(deleted).toEqual([2])
    })

    it('each фильтрует по полям и прокидывает context', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        const context = { prefix: 'user:' }
        const seen: string[] = []

        set.each(
            function (this: typeof context, record) {
                seen.push(`${this.prefix}${String(record.getKey())}`)
            },
            { firstName: 'Jane' },
            context,
        )
        expect(seen).toEqual(['user:2'])
    })
})

describe('entity/RecordSet: forwarding и версия', () => {
    it('record.set обновляет строку и ререндерит коллекцию', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        const first = set.at(0)!
        const listener = vi.fn()
        set.subscribe(listener)
        const version = set.getVersion()

        first.set('firstName', 'Johnny')

        expect(first.get('firstName')).toBe('Johnny')
        expect(set.getItems()[0].firstName).toBe('Johnny')
        expect(set.getVersion()).toBe(version + 1)
        expect(listener).toHaveBeenCalledTimes(1)
    })

    it('instance-state записи попадает в wire.i коллекции', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        const first = set.at(0)!

        first._setInstanceState({ selected: true })
        expect(set.toJSON().i).toEqual({ '0': { selected: true } })

        first._setInstanceState({})
        expect(set.toJSON().i).toBeUndefined()
    })

    it('record.resetChanges не отрывает запись от строки коллекции', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        const first = set.at(0)!

        first.set('firstName', 'Johnny')
        first.resetChanges()
        expect(first.get('firstName')).toBe('John')

        first.set('firstName', 'Johnny')
        expect(set.getItems()[0].firstName).toBe('Johnny')
    })

    it('destroy отписывает дочерние записи', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        const first = set.at(0)!
        const listener = vi.fn()
        set.subscribe(listener)

        set.destroy()
        first.set('firstName', 'Johnny')
        expect(listener).not.toHaveBeenCalled()
    })
})

describe('entity/RecordSet: мутации', () => {
    it('add вставляет строку, чистит кеш и добавляет поля', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })
        const oldFirst = set.at(0)

        set.add({ id: 3, firstName: 'Bob', lastName: 'Brown', age: 30 }, 0)

        expect(set.getItems().map((user) => user.id)).toEqual([3, 1, 2])
        expect(set.at(0)).not.toBe(oldFirst)
        expect(set.at(0)?.get('age')).toBe(30)
        expect(set.getFields().map((field) => field.getName())).toContain('age')
        expect(set.toJSON().d.every((row) => row.length === set.toJSON().s.length)).toBe(true)
    })

    it('add принимает live-запись и instance-state', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })
        const user = new User({ rawData: { id: 3, firstName: 'Bob', lastName: 'Brown' } })
        user._setInstanceState({ selected: true })

        set.add(user)

        expect(set.getItems()[2]).toEqual({ id: 3, firstName: 'Bob', lastName: 'Brown' })
        expect(set.toJSON().i).toEqual({ '2': { selected: true } })
    })

    it('addAll вставляет пачку с одним уведомлением', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })
        const listener = vi.fn()
        set.subscribe(listener)

        set.addAll(
            [
                { id: 3, firstName: 'Bob', lastName: 'Brown' },
                { id: 4, firstName: 'Alice', lastName: 'Green' },
            ],
            1,
        )

        expect(set.getItems().map((user) => user.id)).toEqual([1, 3, 4, 2])
        expect(listener).toHaveBeenCalledTimes(1)
    })

    it('remove удаляет live-запись и plain-объект по ключу', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })
        const first = set.at(0)!

        set.remove(first)
        expect(set.getItems().map((user) => user.id)).toEqual([2])

        set.remove({ id: 2 } as UserData)
        expect(set.getItems()).toEqual([])
    })

    it('removeAll/clear очищают строки, meta остаётся', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })

        set.removeAll()
        expect(set.getItems()).toEqual([])
        expect(set.getCount()).toBe(5)

        set.add({ id: 7, firstName: 'X', lastName: 'Y' })
        set.clear()
        expect(set.getItems()).toEqual([])
    })

    it('setItems заменяет строки и сохраняет схему', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })

        set.setItems([{ id: 9, firstName: 'New', lastName: 'User' }])

        expect(set.getItems()).toEqual([{ id: 9, firstName: 'New', lastName: 'User' }])
        expect(set.getFields().map((field) => field.getName())).toEqual(['id', 'firstName', 'lastName'])
    })

    it('setMetaData мержит метаданные', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })

        set.setMetaData({ total: 100, more: false })

        expect(set.getMetaData()).toEqual({ total: 100, more: false })
        expect(set.getCount()).toBe(100)
        expect(set.meta).toEqual({ total: 100, more: false })
    })
})

describe('entity/RecordSet: change tracking', () => {
    it('структурные изменения: isChanged → acceptChanges → resetChanges', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })
        expect(set.isChanged()).toBe(false)

        set.add({ id: 3, firstName: 'Bob', lastName: 'Brown' })
        expect(set.isChanged()).toBe(true)
        expect(set.getState()).toBe('changed')

        set.acceptChanges()
        expect(set.isChanged()).toBe(false)
        expect(set.getState()).toBe('clean')

        set.add({ id: 4, firstName: 'Alice', lastName: 'Green' })
        set.resetChanges()
        expect(set.getItems().map((user) => user.id)).toEqual([1, 2, 3])
        expect(set.isChanged()).toBe(false)
    })

    it('изменения записи входят в isChanged коллекции', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })
        set.at(0)?.set('firstName', 'Johnny')
        expect(set.isChanged()).toBe(true)

        set.acceptChanges()
        expect(set.isChanged()).toBe(false)
        expect(set.at(0)?.isChanged()).toBe(false)
    })

    it('resetChanges откатывает значения записей', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })
        set.at(0)?.set('firstName', 'Johnny')
        set.at(1)?.delete()

        set.resetChanges()

        expect(set.getItems().map((user) => user.firstName)).toEqual(['John', 'Jane'])
        expect(set.at(0)?.isDeleted()).toBe(false)
        expect(set.at(1)?.isDeleted()).toBe(false)
    })

    it('delete/undelete помечают все записи', () => {
        const set = new RecordSet<UserData>({ wire: makeUsersWire() })

        set.delete()
        expect(set.isDeleted()).toBe(true)
        expect(set.isChanged()).toBe(true)
        expect(set.getState()).toBe('deleted')
        expect(set.getAll().every((record) => record.isDeleted())).toBe(true)

        set.undelete()
        expect(set.isDeleted()).toBe(false)
        expect(set.isChanged()).toBe(false)
        expect(set.getAll().every((record) => !record.isDeleted())).toBe(true)
    })
})

describe('entity/RecordSet: wire roundtrip и бренды', () => {
    it('fromWire восстанавливает класс записей по _record', () => {
        const wire = makeUsersWire()
        const set = RecordSet.fromWire<UserData>(wire)

        expect(set.at(0)).toBeInstanceOf(User)
        expect(set.getItems()[1]).toEqual({ id: 2, firstName: 'Jane', lastName: 'Doe' })
        expect(set.toJSON()).toBe(wire)
    })

    it('resolveFromWire требует зарегистрированный класс', () => {
        expect(RecordSet.resolveFromWire(makeUsersWire())).toBeInstanceOf(RecordSet)

        clearEntityRegistry()
        expect(RecordSet.resolveFromWire(makeUsersWire())).toBeUndefined()
    })

    it('isWire проверяет форму', () => {
        expect(RecordSet.isWire(makeUsersWire())).toBe(true)
        expect(RecordSet.isWire({ _type: 'recordset', d: [], s: [] })).toBe(true)
        expect(RecordSet.isWire({ _type: 'record', d: [], s: [] })).toBe(false)
        expect(RecordSet.isWire(null)).toBe(false)
    })

    it('isRecordSet проверяет live-бренд, а не wire', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        expect(core.isRecordSet(set)).toBe(true)
        expect(core.isRecordSet(makeUsersWire())).toBe(false)
        expect(core.isRecordSet({})).toBe(false)
    })

    it('бренд не enumerable и не попадает в JSON', () => {
        const set = new RecordSet({ wire: makeUsersWire() })
        expect(Object.getOwnPropertySymbols(RecordSet.prototype)).toContain(Symbol.for('tusten/RecordSet'))
        expect(JSON.stringify(set)).not.toContain('tusten/RecordSet')
    })

    it('isEmpty-набор остаётся рабочим и сериализуется', () => {
        const set = new RecordSet<AnyRecord>()
        expect(set.getItems()).toEqual([])
        expect(set.getAll()).toEqual([])
        expect(set.getCount()).toBe(0)
        expect(set.at(0)).toBeUndefined()
        expect(set.toJSON()).toEqual({ _type: 'recordset', d: [], s: [] })
    })

    it('fromArray создаёт live-коллекцию из plain-массива', () => {
        const set = RecordSet.fromArray<UserData>(
            [
                { id: 1, firstName: 'John', lastName: 'Smith' },
                { id: 2, firstName: 'Jane', lastName: 'Doe' },
            ],
            { record: User },
        )

        expect(set).toBeInstanceOf(RecordSet)
        expect(set.getItems()).toEqual([
            { id: 1, firstName: 'John', lastName: 'Smith' },
            { id: 2, firstName: 'Jane', lastName: 'Doe' },
        ])
        expect(set.toJSON()._type).toBe('recordset')
        expect(set.toJSON()._record).toBe('TestSetUser')
        expect(set.at(0)).toBeInstanceOf(User)
    })
})
