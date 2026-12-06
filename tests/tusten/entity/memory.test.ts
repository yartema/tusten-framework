import { beforeEach, describe, expect, it } from 'vitest'
import {
    DataSet,
    Memory,
    Query,
    Record,
    RecordSet,
    defineRecord,
    isMemory,
    isRecord,
    isWireMemory,
} from '../../../packages/tusten/src/entity'
import type { SerializedMemory, WireRecordSet } from '../../../packages/tusten/src/entity'
import { clearEntityRegistry } from '../../../packages/tusten/src/entity/registry'
import { TustenError } from '../../../packages/tusten/src/core/errors'
import * as core from '../../../packages/tusten/src/index'

interface UserData {
    id: number
    firstName: string
    lastName: string
    age: number
}

class User extends Record<UserData> {
    static readonly entityName = 'TestMemoryUser'

    protected readonly _keyProperty = 'id'
}

class UserSet extends RecordSet<UserData> {}

/**
 * @returns свежие пользователи для каждого теста.
 */
function makeUsers(): UserData[] {
    return [
        { id: 1, firstName: 'John', lastName: 'Smith', age: 30 },
        { id: 2, firstName: 'Jane', lastName: 'Doe', age: 25 },
        { id: 3, firstName: 'Bob', lastName: 'Brown', age: 40 },
    ]
}

/**
 * @returns wire-набор пользователей.
 */
function makeUsersWire(): WireRecordSet {
    return {
        _type: 'recordset',
        _record: 'TestMemoryUser',
        d: [
            [1, 'John', 'Smith', 30],
            [2, 'Jane', 'Doe', 25],
        ],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'firstName', t: 'Строка' },
            { n: 'lastName', t: 'Строка' },
            { n: 'age', t: 'Число целое' },
        ],
        meta: { total: 2 },
    }
}

beforeEach(() => {
    clearEntityRegistry()
    defineRecord(User)
})

describe('entity/Memory: создание и данные', () => {
    it('строит источник из plain-массива и читает live-записи', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), record: User, keyProperty: 'id' })

        expect(memory.getData()).toHaveLength(3)
        expect(memory.getData()[0]).toBeInstanceOf(User)
        expect(memory.getData()[0].get('firstName')).toBe('John')
        expect((await memory.read(2)).get('lastName')).toBe('Doe')
    })

    it('принимает wire-набор и live-RecordSet', async () => {
        const fromWire = new Memory<UserData>({ data: makeUsersWire(), record: User, keyProperty: 'id' })
        expect(fromWire.getData()[0].get('firstName')).toBe('John')

        const source = new RecordSet<UserData>({ rawData: makeUsers(), record: User, keyProperty: 'id' })
        const fromSet = new Memory<UserData>({ data: source, keyProperty: 'id' })
        expect(fromSet.getData()).toHaveLength(3)
    })

    it('пустая память отдаёт пустую коллекцию', async () => {
        const memory = new Memory<UserData>()
        const data = await memory.query()

        expect(data).toBeInstanceOf(DataSet)
        expect(data.getAll()).toBeInstanceOf(RecordSet)
        expect(data.getAll().getCount()).toBe(0)
    })

    it('клон по умолчанию защищает исходные данные', async () => {
        const source = makeUsers()
        const memory = new Memory<UserData>({ data: source, keyProperty: 'id' })

        await memory.destroy(1)

        expect(source).toHaveLength(3)
        expect(memory.getData()).toHaveLength(2)
    })

    it('clone: false работает с исходным набором напрямую', async () => {
        const source = makeUsers()
        const memory = new Memory<UserData>({ data: source, keyProperty: 'id', clone: false })

        await memory.destroy(1)

        expect(memory.getData()).toHaveLength(2)
    })

    it('бросает TustenError на некорректные данные', () => {
        expect(() => new Memory({ data: 42 as never })).toThrow(TustenError)
    })
})

describe('entity/Memory: query', () => {
    it('возвращает DataSet с items/total/meta', async () => {
        const memory = new Memory<UserData>({
            data: makeUsers(),
            record: User,
            listModule: UserSet,
            keyProperty: 'id',
        })
        const data = await memory.query()

        expect(data.getAll()).toBeInstanceOf(UserSet)
        expect(data.getAll().getItems()).toEqual(makeUsers())
        expect(data.getAll().getCount()).toBe(3)
        expect(data.getAll().getMetaData()).toEqual({ total: 3, more: false })
        expect(data.getScalar('total')).toBe(3)
        expect(data.getScalar('more')).toBe(false)
        expect(data.getAll().at(0)).toBeInstanceOf(User)
    })

    it('фильтрует операторами eq/ne/gt/gte/lt/lte/in/like', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), keyProperty: 'id' })

        expect((await memory.query(new Query().eq('lastName', 'Smith'))).getAll().getItems()).toEqual([
            { id: 1, firstName: 'John', lastName: 'Smith', age: 30 },
        ])
        expect((await memory.query(new Query().ne('id', 1))).getAll().getCount()).toBe(2)
        expect((await memory.query(new Query().gt('age', 30))).getAll().getCount()).toBe(1)
        expect((await memory.query(new Query().gte('age', 30))).getAll().getCount()).toBe(2)
        expect((await memory.query(new Query().lt('age', 30))).getAll().getCount()).toBe(1)
        expect((await memory.query(new Query().lte('age', 30))).getAll().getCount()).toBe(2)
        expect((await memory.query(new Query().in('id', [1, 3]))).getAll().getCount()).toBe(2)
        expect((await memory.query(new Query().like('lastName', '%sm%'))).getAll().getCount()).toBe(1)
        expect((await memory.query(new Query().like('firstName', 'J_n%'))).getAll().getCount()).toBe(1)
    })

    it('поддерживает where: plain-объект, массив и функцию-предикат', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), keyProperty: 'id' })

        expect((await memory.query(new Query().where({ firstName: 'Jane' }))).getAll().getCount()).toBe(1)
        expect(
            (await memory.query(new Query().where([{ field: 'age', op: 'gte', value: 30 }, { firstName: 'Bob' }])))
                .getAll()
                .getCount(),
        ).toBe(1)

        const adults = await memory.query(new Query().where((record) => Number(record.get('age')) >= 30))
        expect(adults.getAll().getCount()).toBe(2)
    })

    it('бросает TustenError на неизвестный оператор', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), keyProperty: 'id' })
        await expect(memory.query(new Query().where({ field: 'age', op: 'between', value: 1 }))).rejects.toThrow(
            TustenError,
        )
    })

    it('сортирует по нескольким полям и nullPolicy', async () => {
        interface Row {
            id: number
            name: string
            age: number | null
        }

        const memory = new Memory<Row>({
            data: [
                { id: 1, name: 'B', age: null },
                { id: 2, name: 'A', age: 20 },
                { id: 3, name: 'C', age: 10 },
            ],
            keyProperty: 'id',
        })

        const desc = await memory.query(new Query().orderBy('name', true))
        expect(
            desc
                .getAll()
                .getItems()
                .map((item) => item.name),
        ).toEqual(['C', 'B', 'A'])

        const nullLast = await memory.query(new Query().orderBy('age', false, true))
        expect(
            nullLast
                .getAll()
                .getItems()
                .map((item) => item.id),
        ).toEqual([3, 2, 1])

        const nullFirst = await memory.query(new Query().orderBy('age', false, false))
        expect(
            nullFirst
                .getAll()
                .getItems()
                .map((item) => item.id),
        ).toEqual([1, 3, 2])
    })

    it('пагинирует и считает total/more', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), keyProperty: 'id' })

        const first = await memory.query(new Query().orderBy('id').limit(2))
        expect(
            first
                .getAll()
                .getItems()
                .map((item) => item.id),
        ).toEqual([1, 2])
        expect(first.getAll().getCount()).toBe(3)
        expect(first.getAll().getMetaData()).toEqual({ total: 3, more: true })

        const rest = await memory.query(new Query().orderBy('id').offset(2))
        expect(
            rest
                .getAll()
                .getItems()
                .map((item) => item.id),
        ).toEqual([3])
        expect(rest.getAll().getMetaData()).toEqual({ total: 3, more: false })

        const empty = await memory.query(new Query().offset(3))
        expect(empty.getAll().getItems()).toEqual([])
        expect(empty.getScalar('total')).toBe(3)
        expect(empty.getScalar('more')).toBe(false)
    })
})

describe('entity/Memory: CRUD', () => {
    it('read читает по ключу и бросает при отсутствии', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), record: User, keyProperty: 'id' })

        const record = await memory.read(2)
        expect(record.getRawData()).toEqual({ id: 2, firstName: 'Jane', lastName: 'Doe', age: 25 })
        expect(record).toBeInstanceOf(User)

        await expect(memory.read(99)).rejects.toThrow(TustenError)
    })

    it('create добавляет запись, update фиксирует изменения без дубликата', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), record: User, keyProperty: 'id' })

        const created = await memory.create({ id: 4, firstName: 'Ann', lastName: 'Lee', age: 22 })
        expect(created).toBeInstanceOf(User)
        expect(created.isNew()).toBe(true)
        expect((await memory.read(4)).get('firstName')).toBe('Ann')

        created.set('firstName', 'Anna')
        await memory.update(created)

        expect(created.isNew()).toBe(false)
        expect(memory.getData()).toHaveLength(4)
        expect((await memory.read(4)).get('firstName')).toBe('Anna')
    })

    it('update обновляет существующие записи и коллекции', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), record: User, keyProperty: 'id' })
        const record = await memory.read(1)
        record.set('lastName', 'Johnson')
        await memory.update(record)
        expect((await memory.read(1)).get('lastName')).toBe('Johnson')

        const changes = new RecordSet<UserData>({
            rawData: [
                { id: 2, firstName: 'Jane', lastName: 'Smith', age: 26 },
                { id: 3, firstName: 'Bob', lastName: 'Brown', age: 41 },
            ],
            record: User,
            keyProperty: 'id',
        })
        await memory.update(changes)

        expect(memory.getData()).toHaveLength(3)
        expect((await memory.read(2)).get('lastName')).toBe('Smith')
        expect((await memory.read(3)).get('age')).toBe(41)
    })

    it('move переставляет записи и меняет родителя', async () => {
        const memory = new Memory<UserData>({
            data: makeUsers(),
            record: User,
            keyProperty: 'id',
        })

        await memory.move(3, 1, { position: 'before' })
        expect(memory.getData().map((item) => item.get('id'))).toEqual([3, 1, 2])

        await memory.move(2, 3, { position: 'on', parentProperty: 'parentId' })
        expect((await memory.read(2)).get('parentId' as never)).toBe(3)
    })

    it('destroy удаляет одну запись и массив ключей', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), record: User, keyProperty: 'id' })

        await memory.destroy(1)
        expect(memory.getData().map((item) => item.get('id'))).toEqual([2, 3])

        await memory.destroy([2, 3])
        expect(memory.getData()).toEqual([])

        await memory.destroy(99)
        expect(memory.getData()).toEqual([])
    })
})

describe('entity/Memory: wire', () => {
    it('toJSON отдаёт _type memory, wire-данные и entityName', () => {
        const memory = new Memory<UserData>({ data: makeUsers(), record: User, keyProperty: 'id' })
        const wire = memory.toJSON()

        expect(wire._type).toBe('memory')
        expect(wire.options.keyProperty).toBe('id')
        expect(wire.options.record).toBe('TestMemoryUser')
        expect(wire.options.clone).toBe(true)
        expect(isWireMemory(wire)).toBe(true)
        expect(Memory.isWire(wire)).toBe(true)
        expect((wire.options.data as WireRecordSet)._type).toBe('recordset')
        expect((wire.options.data as WireRecordSet).d).toHaveLength(3)
    })

    it('fromWire восстанавливает данные и класс записи из реестра', async () => {
        const memory = new Memory<UserData>({ data: makeUsers(), record: User, keyProperty: 'id' })
        const restored = Memory.fromWire<UserData>(memory.toJSON())

        expect(restored).toBeInstanceOf(Memory)
        expect(restored.getData()).toHaveLength(3)
        expect(restored.getData()[0]).toBeInstanceOf(User)
        expect((await restored.read(2)).get('firstName')).toBe('Jane')
    })

    it('fromWire без _entity даёт базовый Record', () => {
        const wire: SerializedMemory = {
            _type: 'memory',
            options: {
                data: {
                    _type: 'recordset',
                    d: [[1, 'John']],
                    s: [
                        { n: 'id', t: 'Число целое' },
                        { n: 'firstName', t: 'Строка' },
                    ],
                },
                keyProperty: 'id',
            },
        }

        const restored = Memory.fromWire(wire)
        expect(restored.getData()[0]).not.toBeInstanceOf(User)
        expect(restored.getData()[0].get('firstName')).toBe('John')
    })

    it('fromWire бросает TustenError на чужой wire', () => {
        expect(() => Memory.fromWire({ _type: 'query' } as never)).toThrow(TustenError)
    })

    it('isMemory/isRecord работают по брендам, Memory экспортируется из @tusten/core', () => {
        const memory = new Memory()

        expect(isMemory(memory)).toBe(true)
        expect(isRecord(memory)).toBe(false)
        expect(core.Memory).toBe(Memory)
        expect(core.isWireMemory({ _type: 'memory', options: {} })).toBe(true)
    })
})
