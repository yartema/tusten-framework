import { beforeEach, describe, expect, it } from 'vitest'
import { Record, createField, defineRecord } from '../../../packages/tusten/src/entity'
import type { AnyRecord, WireRecord } from '../../../packages/tusten/src/entity'
import { clearEntityRegistry } from '../../../packages/tusten/src/entity/registry'
import { TustenError } from '../../../packages/tusten/src/core/errors'

interface UserData {
    id: number
    firstName: string
    lastName: string
    displayName?: string
    fullName?: string
    token?: string
    shadow?: string
}

class User extends Record<UserData> {
    static readonly entityName = 'TestUser'

    protected readonly _keyProperty = 'id'

    protected readonly _properties = {
        displayName: {
            get(this: User): string {
                return `${this.get('firstName')} ${this.get('lastName')}`
            },
        },
        fullName: {
            get(this: User): string {
                return this.get('displayName') ?? ''
            },
            set(this: User, value: string): void {
                const [first, ...rest] = value.split(' ')
                this.set('firstName', first ?? '')
                this.set('lastName', rest.join(' '))
            },
        },
        token: {
            def: 'anon',
        },
        shadow: {
            set(this: User, value: string): void {
                void value
            },
        },
    }
}

beforeEach(() => {
    clearEntityRegistry()
    defineRecord(User)
})

describe('entity/Record: plain-данные и wire', () => {
    it('строит wire из rawData с auto-schema', () => {
        const joinedAt = new Date('2024-05-06T07:08:09.000Z')
        const rec = new Record({
            rawData: {
                id: 1,
                name: 'John',
                active: true,
                score: 1.5,
                joinedAt,
                tags: ['a'],
                meta: { x: 1 },
            },
        })

        expect(rec.get('id')).toBe(1)
        expect(rec.get('name')).toBe('John')
        expect(rec.get('active')).toBe(true)
        expect(rec.get('score')).toBe(1.5)
        expect(rec.get('joinedAt')).toEqual(joinedAt)
        expect(rec.get('tags')).toEqual(['a'])
        expect(rec.get('meta')).toEqual({ x: 1 })

        expect(rec.getRawData()).toEqual({
            id: 1,
            name: 'John',
            active: true,
            score: 1.5,
            joinedAt,
            tags: ['a'],
            meta: { x: 1 },
        })

        const wire = rec.toJSON()
        expect(wire._type).toBe('record')
        expect(wire.s.map((schema) => schema.n)).toEqual(['id', 'name', 'active', 'score', 'joinedAt', 'tags', 'meta'])
        expect(wire.s.map((schema) => schema.t)).toEqual([
            'Число целое',
            'Строка',
            'Логическое',
            'Число дробное',
            'Дата',
            'Массив',
            'Объект',
        ])
    })

    it('wire JSON-safe: Date уезжает строкой', () => {
        const rec = new Record({ rawData: { joinedAt: new Date('2024-05-06T07:08:09.000Z') } })
        const parsed = JSON.parse(JSON.stringify(rec.toJSON())) as WireRecord
        expect(parsed.d[0]).toBe('2024-05-06T07:08:09.000Z')
        expect(rec.get('joinedAt')).toBeInstanceOf(Date)
    })

    it('toJSON/toWire отдают wire за O(1) (тот же объект)', () => {
        const rec = new Record({ rawData: { id: 1 } })
        expect(rec.toJSON()).toBe(rec.toWire())
        expect(rec.toJSON()).toBe(rec.toJSON())
    })

    it('getRawData материализует новый plain-объект', () => {
        const rec = new Record({ rawData: { id: 1 } })
        expect(rec.getRawData()).toEqual({ id: 1 })
        expect(rec.getRawData()).not.toBe(rec.getRawData())
    })

    it('явная схема fields задаёт порядок, остальные поля — auto-schema', () => {
        const fields = [createField({ n: 'id', t: 'Число целое' }), createField({ n: 'name', t: 'Строка' })]
        const rec = new Record({ rawData: { name: 'x', extra: true, id: 1 }, fields })
        expect(rec.getEnumerator()).toEqual(['id', 'name', 'extra'])
        expect(rec.get('extra')).toBe(true)
    })

    it('set добавляет новое поле и меняет схему', () => {
        const rec = new Record<AnyRecord>({ rawData: { a: 1 } })
        rec.set('b', 'x')

        expect(rec.get('b')).toBe('x')
        expect(rec.get('a')).toBe(1)
        expect(rec.has('b')).toBe(true)
        expect(rec.has('nope')).toBe(false)
        expect(rec.toJSON().s.map((schema) => schema.n)).toEqual(['a', 'b'])
        expect(rec.getChanges()).toEqual({ b: 'x' })
    })

    it('set(patch) пишет несколько полей', () => {
        const rec = new Record<AnyRecord>({ rawData: { a: 1, b: 2 } })
        rec.set({ a: 10, b: 20 })
        expect(rec.getRawData()).toEqual({ a: 10, b: 20 })
        expect(rec.getChanges()).toEqual({ a: 10, b: 20 })
    })
})

describe('entity/Record: computed и instance-state', () => {
    it('computed get и set-проекция', () => {
        const user = new User({ rawData: { id: 10, firstName: 'John', lastName: 'Smith' } })
        expect(user.get('displayName')).toBe('John Smith')
        expect(user.get('token')).toBe('anon')

        user.set('fullName', 'Jane Doe')
        expect(user.get('firstName')).toBe('Jane')
        expect(user.get('lastName')).toBe('Doe')
        expect(user.get('displayName')).toBe('Jane Doe')
    })

    it('set без возврата и без get пишет instance-state, а не wire', () => {
        const user = new User({ rawData: { id: 10, firstName: 'John', lastName: 'Smith' } })
        user.set('shadow', 'x')

        expect(user.get('shadow')).toBe('x')
        expect(user.getRawData()).not.toHaveProperty('shadow')
        expect(user.getInstanceState()).toEqual({ shadow: 'x' })
        expect(user.toJSON().i).toEqual({ shadow: 'x' })
    })

    it('_setInstanceState синхронизирует wire.i', () => {
        const user = new User({ rawData: { id: 10, firstName: 'John', lastName: 'Smith' } })
        user._setInstanceState({ selected: true })
        expect(user.getInstanceState()).toEqual({ selected: true })
        expect(user.toJSON().i).toEqual({ selected: true })

        user._setInstanceState({})
        expect(user.getInstanceState()).toBeNull()
        expect(user.toJSON().i).toBeUndefined()
    })

    it('getProperties/getDefault', () => {
        const user = new User({ rawData: { id: 10, firstName: 'John', lastName: 'Smith' } })
        expect(user.getProperties()).toHaveProperty('displayName')
        expect(user.getDefault('token')).toBe('anon')

        const rec = new Record({ rawData: { count: 1 } })
        expect(rec.getProperties()).toBeNull()
        expect(rec.getDefault('count')).toBe(0)
        expect(rec.getDefault('nope')).toBeUndefined()
    })
})

describe('entity/Record: ключ, итерация, readonly', () => {
    it('getKeyProperty: _keyProperty → id → Id → пусто', () => {
        const user = new User({ rawData: { id: 10, firstName: 'John', lastName: 'Smith' } })
        expect(user.getKeyProperty()).toBe('id')
        expect(user.getKey()).toBe(10)

        const upper = new Record({ rawData: { Id: 5 } })
        expect(upper.getKeyProperty()).toBe('Id')
        expect(upper.getKey()).toBe(5)

        const noKey = new Record({ rawData: { code: 'x' } })
        expect(noKey.getKeyProperty()).toBe('')
        expect(noKey.getKey()).toBeUndefined()
    })

    it('keyProperty из опций приоритетнее', () => {
        const rec = new Record({ rawData: { code: 'x', id: 1 }, keyProperty: 'code' })
        expect(rec.getKeyProperty()).toBe('code')
        expect(rec.getKey()).toBe('x')
    })

    it('each/getEnumerator/getModels', () => {
        const user = new User({ rawData: { id: 10, firstName: 'John', lastName: 'Smith' } })
        expect(user.getEnumerator()).toEqual(['id', 'firstName', 'lastName'])

        const collected: Array<[string, unknown]> = []
        user.each((value, name) => collected.push([name, value]))
        expect(collected).toEqual([
            ['id', 10],
            ['firstName', 'John'],
            ['lastName', 'Smith'],
        ])
        expect(user.getModels().map((field) => field.getName())).toEqual(['id', 'firstName', 'lastName'])
    })

    it('readonly из опций и из wire игнорирует set', () => {
        const byOption = new Record<AnyRecord>({ rawData: { id: 1 }, readonly: ['id'] })
        byOption.set('id', 2)
        expect(byOption.get('id')).toBe(1)
        expect(byOption.isChanged()).toBe(false)

        const byWire = new Record({
            wire: {
                _type: 'record',
                d: ['1'],
                s: [{ n: 'id', t: 'Строка', readonly: true }],
            },
        })
        byWire.set('id', '2')
        expect(byWire.get('id')).toBe('1')
        expect(byWire.isChanged()).toBe(false)
    })
})

describe('entity/Record: change tracking', () => {
    it('set → changed → acceptChanges → clean', () => {
        const rec = new Record({ rawData: { id: 1, name: 'a' } })
        expect(rec.getState()).toBe('clean')
        expect(rec.isChanged()).toBe(false)

        rec.set('name', 'b')
        expect(rec.getState()).toBe('changed')
        expect(rec.isChanged()).toBe(true)
        expect(rec.getChanges()).toEqual({ name: 'b' })
        expect(rec.toJSON().f).toBe(1)

        rec.acceptChanges()
        expect(rec.getState()).toBe('clean')
        expect(rec.isChanged()).toBe(false)
        expect(rec.getChanges()).toEqual({})
        expect(rec.toJSON().f).toBe(0)
    })

    it('resetChanges откатывает значения и схему', () => {
        const rec = new Record<AnyRecord>({ rawData: { id: 1, name: 'a' } })
        rec.set('name', 'b')
        rec.set('extra', 'new')
        rec.resetChanges()

        expect(rec.get('name')).toBe('a')
        expect(rec.get('extra')).toBeUndefined()
        expect(rec.toJSON().s.map((schema) => schema.n)).toEqual(['id', 'name'])
        expect(rec.getState()).toBe('clean')
    })

    it('новая запись: n/getChanges/acceptChanges', () => {
        const rec = new Record({ rawData: { id: 1, name: 'a' }, isNew: true })
        expect(rec.isNew()).toBe(true)
        expect(rec.getState()).toBe('new')
        expect(rec.isChanged()).toBe(true)
        expect(rec.getChanges()).toEqual({ id: 1, name: 'a' })
        expect(rec.toJSON().n).toBe(true)

        rec.acceptChanges()
        expect(rec.isNew()).toBe(false)
        expect(rec.getState()).toBe('clean')
        expect(rec.toJSON().n).toBe(false)
    })

    it('delete/undelete/acceptChanges', () => {
        const rec = new Record({ rawData: { id: 1 } })
        rec.delete()
        expect(rec.isDeleted()).toBe(true)
        expect(rec.getState()).toBe('deleted')
        expect(rec.isChanged()).toBe(true)
        expect(rec.toJSON().del).toBe(true)

        rec.undelete()
        expect(rec.isDeleted()).toBe(false)
        expect(rec.getState()).toBe('clean')
        expect(rec.toJSON().del).toBe(false)

        rec.delete()
        rec.acceptChanges()
        expect(rec.isDeleted()).toBe(false)
        expect(rec.getState()).toBe('clean')
        expect(rec.toJSON().del).toBe(false)
    })

    it('подписка и версия', () => {
        const rec = new Record({ rawData: { id: 1, name: 'a' } })
        const versions: number[] = []
        const unsubscribe = rec.subscribe(() => versions.push(rec.getVersion()))
        const initial = rec.getVersion()

        rec.set('name', 'b')
        expect(rec.getVersion()).toBe(initial + 1)
        expect(versions).toEqual([initial + 1])

        rec.set('name', 'b')
        expect(rec.getVersion()).toBe(initial + 1)

        unsubscribe()
        rec.set('name', 'c')
        expect(versions).toEqual([initial + 1])

        rec.destroy()
        const afterDestroy = rec.getVersion()
        rec.set('name', 'd')
        expect(rec.getVersion()).toBe(afterDestroy)
        expect(rec.isDestroyed()).toBe(true)
    })
})

describe('entity/Record: wire roundtrip и реестр', () => {
    const userWire: WireRecord = {
        _type: 'record',
        _entity: 'TestUser',
        d: [1, 'John', 'Smith'],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'firstName', t: 'Строка' },
            { n: 'lastName', t: 'Строка' },
        ],
        f: 1,
        n: true,
        del: false,
        i: { selected: true },
    }

    it('fromWire восстанавливает класс по _entity', () => {
        const rec = Record.fromWire<UserData>(userWire)
        expect(rec).toBeInstanceOf(User)
        expect(rec.getKey()).toBe(1)
        expect(rec.get('firstName')).toBe('John')
        expect(rec.getInstanceState()).toEqual({ selected: true })
        expect(rec.toJSON()).toBe(userWire)
        expect(rec.getState()).toBe('new')
    })

    it('fromWire без _entity даёт базовый Record', () => {
        const wire: WireRecord = {
            _type: 'record',
            d: ['x'],
            s: [{ n: 'name', t: 'Строка' }],
        }
        const rec = Record.fromWire(wire)
        expect(rec).toBeInstanceOf(Record)
        expect(rec.get('name')).toBe('x')
    })

    it('fromWire c options.record приоритетнее _entity', () => {
        const wire: WireRecord = {
            _type: 'record',
            d: [7, 'A', 'B'],
            s: [
                { n: 'id', t: 'Число целое' },
                { n: 'firstName', t: 'Строка' },
                { n: 'lastName', t: 'Строка' },
            ],
        }
        const rec = Record.fromWire<UserData>(wire, { record: User })
        expect(rec).toBeInstanceOf(User)
        expect(rec.getKey()).toBe(7)
    })

    it('resolveFromWire: только зарегистрированные классы', () => {
        expect(Record.resolveFromWire(userWire)).toBeInstanceOf(User)

        clearEntityRegistry()
        expect(Record.resolveFromWire(userWire)).toBeUndefined()
    })

    it('plain → wire → live даёт те же данные', () => {
        const date = new Date('2024-01-01T00:00:00.000Z')
        const source = new Record({ rawData: { id: 1, name: 'a', joinedAt: date } })
        const restored = Record.fromWire(source.toJSON())
        expect(restored.getRawData()).toEqual({ id: 1, name: 'a', joinedAt: date })
    })

    it('isWire проверяет форму', () => {
        expect(Record.isWire(userWire)).toBe(true)
        expect(Record.isWire({ _type: 'record', d: [], s: [] })).toBe(true)
        expect(Record.isWire({ _type: 'recordset', d: [], s: [] })).toBe(false)
        expect(Record.isWire(null)).toBe(false)
        expect(Record.isWire({})).toBe(false)
    })

    it('конструктор с некорректным wire бросает TustenError', () => {
        expect(() => new Record({ wire: {} as WireRecord })).toThrow(TustenError)
    })

    it('fromObject создаёт live-запись из plain-объекта', () => {
        const rec = Record.fromObject({ id: 1, name: 'John' })

        expect(rec).toBeInstanceOf(Record)
        expect(rec.getRawData()).toEqual({ id: 1, name: 'John' })
        expect(rec.toJSON()._type).toBe('record')
        expect(rec.toJSON()._entity).toBeUndefined()
    })

    it('fromObject на подклассе проставляет _entity', () => {
        const rec = User.fromObject({ id: 1, firstName: 'John', lastName: 'Doe' })

        expect(rec).toBeInstanceOf(User)
        expect(rec.toJSON()._entity).toBe('TestUser')
        expect(rec.toJSON().s.map((schema) => schema.n)).toEqual(['id', 'firstName', 'lastName'])
    })
})

describe('entity/Record: defineRecord', () => {
    it('без static entityName бросает TustenError', () => {
        class NoName extends Record<AnyRecord> {}
        expect(() => defineRecord(NoName)).toThrow(TustenError)
    })

    it('defineRecord регистрирует класс и возвращает его', () => {
        class Another extends Record<AnyRecord> {
            static readonly entityName = 'AnotherEntity'
        }
        expect(defineRecord(Another)).toBe(Another)
        const wire: WireRecord = { _type: 'record', _entity: 'AnotherEntity', d: [], s: [] }
        expect(Record.fromWire(wire)).toBeInstanceOf(Another)
    })
})
