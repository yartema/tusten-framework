import { beforeEach, describe, expect, it } from 'vitest'
import { Query, isWireQuery } from '../../../packages/tusten/src/entity'
import { clearEntityRegistry } from '../../../packages/tusten/src/entity/registry'
import { TustenError } from '../../../packages/tusten/src/core/errors'
import * as core from '../../../packages/tusten/src/index'

beforeEach(() => {
    clearEntityRegistry()
})

describe('entity/Query: операторы', () => {
    it('собирает операторы в filter', () => {
        const query = new Query()
            .eq('role', 'admin')
            .ne('blocked', true)
            .gt('age', 18)
            .gte('rating', 4)
            .lt('debt', 100)
            .lte('discount', 15)
            .in('status', ['active', 'pending'])
            .like('lastName', '%Sm%')

        expect(query.getWhere()).toEqual([
            { field: 'role', op: 'eq', value: 'admin' },
            { field: 'blocked', op: 'ne', value: true },
            { field: 'age', op: 'gt', value: 18 },
            { field: 'rating', op: 'gte', value: 4 },
            { field: 'debt', op: 'lt', value: 100 },
            { field: 'discount', op: 'lte', value: 15 },
            { field: 'status', op: 'in', value: ['active', 'pending'] },
            { field: 'lastName', op: 'like', value: '%Sm%' },
        ])
    })

    it('одно условие остаётся объектом (без массива)', () => {
        const query = new Query().eq('id', 1)
        expect(query.getWhere()).toEqual({ field: 'id', op: 'eq', value: 1 })
        expect(query.toParams().filter).toEqual({ field: 'id', op: 'eq', value: 1 })
    })

    it('where принимает { field, op, value }', () => {
        const query = new Query().where({ field: 'age', op: 'gte', value: 18 })
        expect(query.getWhere()).toEqual({ field: 'age', op: 'gte', value: 18 })
    })

    it('where принимает plain-объект как набор eq', () => {
        const query = new Query().where({ role: 'admin', active: true })
        expect(query.getWhere()).toEqual([
            { field: 'role', op: 'eq', value: 'admin' },
            { field: 'active', op: 'eq', value: true },
        ])
    })

    it('where принимает предикат и сохраняет его', () => {
        const predicate = (record: { get(name: string): unknown }): boolean => record.get('active') === true
        const query = new Query().where(predicate)
        expect(query.getWhere()).toBe(predicate)
    })

    it('where принимает массив выражений', () => {
        const query = new Query().where([
            { field: 'a', op: 'eq', value: 1 },
            { field: 'b', op: 'eq', value: 2 },
        ])
        expect(query.getWhere()).toEqual([
            { field: 'a', op: 'eq', value: 1 },
            { field: 'b', op: 'eq', value: 2 },
        ])
    })

    it('некорректные аргументы бросают TustenError', () => {
        expect(() => new Query().eq('', 1)).toThrow(TustenError)
        expect(() => new Query().in('id', 'x' as unknown as unknown[])).toThrow(TustenError)
        expect(() => new Query().where(42 as unknown as Record<string, never>)).toThrow(TustenError)
    })
})

describe('entity/Query: сортировка, пагинация, meta', () => {
    it('orderBy/limit/offset/meta собираются в toParams', () => {
        const query = new Query()
            .orderBy('lastName', true)
            .orderBy('firstName')
            .orderBy('id', false, true)
            .limit(20)
            .offset(40)
            .meta({ navigationType: 'position' })
            .meta({ extra: 1 })

        expect(query.getOrderBy()).toEqual([
            { field: 'lastName', desc: true },
            { field: 'firstName', desc: false },
            { field: 'id', desc: false, nullPolicy: true },
        ])
        expect(query.getLimit()).toBe(20)
        expect(query.getOffset()).toBe(40)
        expect(query.getMeta()).toEqual({ navigationType: 'position', extra: 1 })
        expect(query.toParams()).toEqual({
            orderBy: [
                { field: 'lastName', desc: true },
                { field: 'firstName', desc: false },
                { field: 'id', desc: false, nullPolicy: true },
            ],
            limit: 20,
            offset: 40,
            meta: { navigationType: 'position', extra: 1 },
        })
    })

    it('getOrderBy/getMeta возвращают копии', () => {
        const query = new Query().orderBy('id').meta({ a: 1 })
        query.getOrderBy()[0].field = 'changed'
        query.getMeta().a = 2
        expect(query.getOrderBy()).toEqual([{ field: 'id', desc: false }])
        expect(query.getMeta()).toEqual({ a: 1 })
    })

    it('некорректные limit/offset/orderBy/meta бросают TustenError', () => {
        expect(() => new Query().limit(-1)).toThrow(TustenError)
        expect(() => new Query().limit(1.5)).toThrow(TustenError)
        expect(() => new Query().offset(-1)).toThrow(TustenError)
        expect(() => new Query().orderBy('')).toThrow(TustenError)
        expect(() => new Query().meta([] as unknown as Record<string, never>)).toThrow(TustenError)
    })
})

describe('entity/Query: сериализация', () => {
    it('toParams/fromParams сохраняют форму', () => {
        const query = new Query()
            .where({ role: 'admin', active: true })
            .orderBy('id', true)
            .limit(10)
            .offset(5)
            .meta({ total: 100 })

        const restored = Query.fromParams(query.toParams())
        expect(restored.toParams()).toEqual(query.toParams())
        expect(restored).not.toBe(query)
    })

    it('fromParams принимает одиночный filter и массив filter', () => {
        const single = Query.fromParams({
            filter: { field: 'id', op: 'eq', value: 1 },
            orderBy: [],
            offset: 0,
            meta: {},
        })
        expect(single.getWhere()).toEqual({ field: 'id', op: 'eq', value: 1 })

        const multiple = Query.fromParams({
            filter: [
                { field: 'a', op: 'eq', value: 1 },
                { field: 'b', op: 'eq', value: 2 },
            ],
            orderBy: [],
            offset: 0,
            meta: {},
        })
        expect(multiple.getWhere()).toEqual([
            { field: 'a', op: 'eq', value: 1 },
            { field: 'b', op: 'eq', value: 2 },
        ])
    })

    it('toJSON/fromWire дают _type: query', () => {
        const query = new Query().eq('id', 1).limit(5)
        const wire = query.toJSON()

        expect(wire).toMatchObject({
            _type: 'query',
            filter: { field: 'id', op: 'eq', value: 1 },
            limit: 5,
            offset: 0,
        })
        expect(isWireQuery(wire)).toBe(true)
        expect(Query.isWire(wire)).toBe(true)
        expect(Query.fromWire(wire).toParams()).toEqual(query.toParams())
    })

    it('fromWire проверяет маркер', () => {
        expect(() => Query.fromWire({ _type: 'record' } as never)).toThrow(TustenError)
        expect(isWireQuery({ _type: 'query' })).toBe(true)
        expect(isWireQuery({ _type: 'record' })).toBe(false)
        expect(isWireQuery(null)).toBe(false)
    })

    it('clone и clear', () => {
        const query = new Query().eq('id', 1).orderBy('id').limit(5).offset(1).meta({ a: 1 })
        const copy = query.clone()

        expect(copy).not.toBe(query)
        expect(copy.toParams()).toEqual(query.toParams())

        copy.eq('role', 'admin')
        expect(query.getWhere()).toEqual({ field: 'id', op: 'eq', value: 1 })
        expect(copy.getWhere()).toEqual([
            { field: 'id', op: 'eq', value: 1 },
            { field: 'role', op: 'eq', value: 'admin' },
        ])

        expect(query.clear()).toBe(query)
        expect(query.toParams()).toEqual({ orderBy: [], offset: 0, meta: {} })
    })
})

describe('entity/Query: параметры списочного метода', () => {
    it('toListParams собирает Filter/Sorting/Navigation/AdditionalFields', () => {
        const query = new Query()
            .where({ role: 'admin', status: ['active', 'pending'] })
            .gt('age', 18)
            .orderBy('lastName', true)
            .orderBy('id')
            .select('id, firstName')
            .limit(20)
            .offset(40)

        expect(query.toListParams()).toEqual({
            Filter: {
                role: 'admin',
                status: ['active', 'pending'],
                age: { gt: 18 },
            },
            Sorting: [
                { n: 'lastName', o: true, l: false },
                { n: 'id', o: false, l: true },
            ],
            Navigation: { Offset: 40, Limit: 20, HasMore: true },
            AdditionalFields: ['id', 'firstName'],
        })
    })

    it('Navigation = null без limit/offset', () => {
        expect(new Query().toListParams().Navigation).toBeNull()
        expect(new Query().offset(0).toListParams().Navigation).toBeNull()
        expect(new Query().limit(0).toListParams().Navigation).toEqual({
            Offset: 0,
            Limit: 0,
            HasMore: true,
        })
    })

    it('select принимает строку, массив и объект', () => {
        expect(new Query().select('id name').getSelect()).toEqual({ id: 'id', name: 'name' })
        expect(new Query().select(['id', 'name']).getSelect()).toEqual({ id: 'id', name: 'name' })
        expect(new Query().select({ id: 'Ид', name: 'Имя' }).toListParams().AdditionalFields).toEqual(['Ид', 'Имя'])
    })

    it('select сохраняется в toParams/fromParams и clear', () => {
        const query = new Query().select('id').limit(1)
        expect(query.toParams().select).toEqual({ id: 'id' })
        expect(Query.fromParams(query.toParams()).getSelect()).toEqual({ id: 'id' })
        expect(query.clear().getSelect()).toEqual({})
    })

    it('предикат нельзя отправить в БЛ', () => {
        const query = new Query().where(() => true)
        expect(() => query.toListParams()).toThrow(TustenError)
    })
})

describe('entity/Query: бренд и публичный API', () => {
    it('isQuery работает для live и не работает для wire', () => {
        const query = new Query()
        expect(core.isQuery(query)).toBe(true)
        expect(core.isQuery(query.toJSON())).toBe(false)
        expect(core.isQuery({})).toBe(false)
        expect(core.isRecord(query)).toBe(false)
        expect(core.isDataSet(query)).toBe(false)
    })

    it('Query экспортируется из @tusten/core', () => {
        expect('Query' in core).toBe(true)
        expect(new core.Query().limit(1).getLimit()).toBe(1)
    })
})
