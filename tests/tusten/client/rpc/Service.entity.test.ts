// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Service, isWireService } from '../../../../packages/tusten/src/client/rpc/Service'
import {
    DataSet,
    Query,
    Record,
    RecordSet,
    defineFunction,
    defineRecord,
    isRecord,
    isRecordSet,
    isService,
} from '../../../../packages/tusten/src/entity'
import { clearFunctionRegistry } from '../../../../packages/tusten/src/entity/functions'
import { clearEntityRegistry } from '../../../../packages/tusten/src/entity/registry'
import type { SerializedService, WireRecord, WireRecordSet } from '../../../../packages/tusten/src/types'
import { TustenError } from '../../../../packages/tusten/src/core/errors'

interface UserData {
    id: number
    firstName: string
    lastName: string
}

class User extends Record<UserData> {
    static readonly entityName = 'ServiceTestUser'

    protected readonly _keyProperty = 'id'
}

/**
 * @param body тело ответа.
 * @param status HTTP-статус.
 * @returns `Response` с JSON.
 */
function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
    })
}

/**
 * @param result результат JSON-RPC.
 * @returns успешный ответ.
 */
function rpcOk(result: unknown): Response {
    return jsonResponse({ jsonrpc: '2.0', result, id: 1 })
}

/**
 * @returns wire-запись пользователя.
 */
function makeUserWire(): WireRecord {
    return {
        _type: 'record',
        _entity: 'ServiceTestUser',
        d: [1, 'John', 'Smith'],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'firstName', t: 'Строка' },
            { n: 'lastName', t: 'Строка' },
        ],
    }
}

/**
 * @returns wire-коллекция пользователей.
 */
function makeUsersWire(): WireRecordSet {
    return {
        _type: 'recordset',
        _record: 'ServiceTestUser',
        d: [
            [1, 'John', 'Smith'],
            [2, 'Jane', 'Doe'],
        ],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'firstName', t: 'Строка' },
            { n: 'lastName', t: 'Строка' },
        ],
        meta: { total: 2 },
    }
}

describe('entity/Service', () => {
    let fetchMock: ReturnType<typeof vi.fn>

    beforeEach(() => {
        fetchMock = vi.fn()
        vi.stubGlobal('fetch', fetchMock)
        Service.invalidateAll()
        clearEntityRegistry()
        clearFunctionRegistry()
        defineRecord(User)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    describe('query', () => {
        it('отправляет список параметров БЛ и разбирает plain { items }', async () => {
            fetchMock.mockImplementation(async () =>
                rpcOk({ items: [{ id: 1, firstName: 'John', lastName: 'Smith' }], total: 1 }),
            )
            const service = new Service<UserData>({ endpoint: 'Users', record: User, keyProperty: 'id' })

            const data = await service.query(new Query().eq('firstName', 'John').limit(5))

            expect(data).toBeInstanceOf(DataSet)
            expect(data.getAll().getItems()).toEqual([{ id: 1, firstName: 'John', lastName: 'Smith' }])

            const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
            expect(body.method).toBe('Users.List')
            expect(body.params).toEqual({
                Filter: { firstName: 'John' },
                Sorting: [],
                Navigation: { Offset: 0, Limit: 5, HasMore: true },
                AdditionalFields: [],
            })
        })

        it('передаёт Filter/Sorting/Navigation/AdditionalFields', async () => {
            fetchMock.mockImplementation(async () => rpcOk({ items: [] }))
            const service = new Service<UserData>({ endpoint: 'Users' })

            await service.query(
                new Query()
                    .where({ role: 'admin', status: ['active', 'pending'] })
                    .orderBy('lastName', true)
                    .select('id, firstName')
                    .limit(20)
                    .offset(40),
            )

            const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
            expect(body.params).toEqual({
                Filter: { role: 'admin', status: ['active', 'pending'] },
                Sorting: [{ n: 'lastName', o: true, l: false }],
                Navigation: { Offset: 40, Limit: 20, HasMore: true },
                AdditionalFields: ['id', 'firstName'],
            })
        })

        it('разбирает wire-recordset и создаёт live-записи нужного класса', async () => {
            fetchMock.mockImplementation(async () => rpcOk(makeUsersWire()))
            const service = new Service<UserData>({ endpoint: 'Users', record: User, keyProperty: 'id' })

            const data = await service.query()
            const set = data.getAll<UserData>()

            expect(data.isWire()).toBe(true)
            expect(set).toBeInstanceOf(RecordSet)
            expect(set.at(0)).toBeInstanceOf(User)
            expect(set.at(0)?.get('firstName')).toBe('John')
            expect(set.getCount()).toBe(2)
        })

        it('использует queryMapper', async () => {
            fetchMock.mockImplementation(async () => rpcOk([]))
            const service = new Service({
                endpoint: 'Users',
                queryMapper: (query) => ({ custom: query.getLimit() }),
            })

            await service.query(new Query().limit(3))

            const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
            expect(body.params).toEqual({ custom: 3 })
        })
    })

    describe('read / create', () => {
        it('read из plain { item }', async () => {
            fetchMock.mockImplementation(async () => rpcOk({ item: { id: 2, firstName: 'Jane', lastName: 'Doe' } }))
            const service = new Service<UserData>({ endpoint: 'Users', record: User, keyProperty: 'id' })

            const user = await service.read(2)

            expect(user).toBeInstanceOf(User)
            expect(user.get('firstName')).toBe('Jane')
            const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
            expect(body.method).toBe('Users.Read')
            expect(body.params).toEqual({ id: 2 })
        })

        it('read из wire-записи', async () => {
            fetchMock.mockImplementation(async () => rpcOk(makeUserWire()))
            const service = new Service<UserData>({ endpoint: 'Users', record: User, keyProperty: 'id' })

            const user = await service.read(1)
            expect(user).toBeInstanceOf(User)
            expect(user.getKey()).toBe(1)
        })

        it('read бросает TustenError, если записи нет', async () => {
            fetchMock.mockImplementation(async () => rpcOk({}))
            const service = new Service<UserData>({ endpoint: 'Users' })

            await expect(service.read(404)).rejects.toThrow(TustenError)
        })

        it('create из wire { item }', async () => {
            fetchMock.mockImplementation(async () => rpcOk({ item: makeUserWire() }))
            const service = new Service<UserData>({ endpoint: 'Users', record: User, keyProperty: 'id' })

            const user = await service.create({ firstName: 'John' })

            expect(user).toBeInstanceOf(User)
            expect(user.get('lastName')).toBe('Smith')
            const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
            expect(body.method).toBe('Users.Create')
            expect(body.params).toEqual({ firstName: 'John' })
        })
    })

    describe('update / move / destroy', () => {
        it('update отправляет полный набор и делает acceptChanges', async () => {
            fetchMock.mockImplementation(async () => rpcOk({}))
            const service = new Service<UserData>({ endpoint: 'Users', record: User, keyProperty: 'id' })
            const user = new User({ rawData: { id: 1, firstName: 'John', lastName: 'Smith' }, keyProperty: 'id' })
            user.set('firstName', 'Johnny')

            expect(user.isChanged()).toBe(true)
            await service.update(user)

            const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
            expect(body.method).toBe('Users.Update')
            expect(body.params).toEqual({ id: 1, firstName: 'Johnny', lastName: 'Smith' })
            expect(user.isChanged()).toBe(false)
            expect(user.getChanges()).toEqual({})
        })

        it('updateOnlyChanged отправляет только изменения', async () => {
            fetchMock.mockImplementation(async () => rpcOk({}))
            const service = new Service<UserData>({
                endpoint: 'Users',
                record: User,
                keyProperty: 'id',
                updateOnlyChanged: true,
            })
            const user = new User({ rawData: { id: 1, firstName: 'John', lastName: 'Smith' }, keyProperty: 'id' })
            user.set('firstName', 'Johnny')

            await service.update(user)

            const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
            expect(body.params).toEqual({ firstName: 'Johnny' })
        })

        it('move отправляет ObjectId/DestinationId и метаданные', async () => {
            fetchMock.mockImplementation(async () => rpcOk(null))
            const service = new Service({ endpoint: 'Users' })

            await service.move([1, 2], 3, { position: 'before', parentProperty: 'parentId' })

            const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
            expect(body.method).toBe('Users.Move')
            expect(body.params).toEqual({
                ObjectId: [1, 2],
                DestinationId: 3,
                Order: 'before',
                HierarchyName: 'parentId',
            })
        })

        it('destroy отправляет ключ', async () => {
            fetchMock.mockImplementation(async () => rpcOk(null))
            const service = new Service({ endpoint: 'Users' })

            await service.destroy(7)

            const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
            expect(body.method).toBe('Users.Delete')
            expect(body.params).toEqual({ id: 7 })
        })
    })

    describe('binding / call / cache', () => {
        it('binding переопределяет метод для entity-вызовов', async () => {
            fetchMock.mockImplementation(async () => rpcOk({ items: [], item: { id: 1 } }))
            const service = new Service({
                endpoint: 'Users',
                binding: { query: 'ListAll', read: 'Get' },
            })

            await service.query()
            await service.read(1)

            const methods = fetchMock.mock.calls.map(
                ([, init]) => JSON.parse((init as RequestInit).body as string).method,
            )
            expect(methods).toEqual(['Users.ListAll', 'Users.Get'])
        })

        it('call возвращает live-записи и не мутирует кэш', async () => {
            fetchMock.mockImplementation(async () => rpcOk(makeUsersWire()))
            const service = new Service<UserData>({
                endpoint: 'Users',
                record: User,
                keyProperty: 'id',
                cache: 30_000,
            })

            const first = await service.call<RecordSet<UserData>>('List')
            expect(isRecordSet(first)).toBe(true)
            first.at(0)?.set('firstName', 'Changed')

            const second = await service.call<RecordSet<UserData>>('List')
            expect(fetchMock).toHaveBeenCalledTimes(1)
            expect(second).not.toBe(first)
            expect(second.at(0)?.get('firstName')).toBe('John')
        })

        it('call сохраняет обратную совместимость с plain-ответом', async () => {
            fetchMock.mockImplementation(async () => rpcOk({ id: 1, firstName: 'John' }))
            const service = new Service({ endpoint: 'Users', record: User })

            const value = await service.call<{ id: number; firstName: string }>('Info')

            expect(isRecord(value)).toBe(false)
            expect(value).toEqual({ id: 1, firstName: 'John' })
        })

        it('SSR-executor используется вместо fetch', async () => {
            vi.stubGlobal('window', undefined)
            const cache = new Map()
            const executor = vi.fn(async () => rpcOk(makeUsersWire()))
            ;(globalThis as unknown as { __rootRpcGetContext?: () => unknown }).__rootRpcGetContext = () => ({
                executor,
                headers: { cookie: 'a=b' },
                cache,
            })

            try {
                const service = new Service<UserData>({ endpoint: 'Users', record: User, keyProperty: 'id' })
                const data = await service.query()

                expect(executor).toHaveBeenCalledTimes(1)
                expect(fetchMock).not.toHaveBeenCalled()
                expect(data.getAll().at(0)).toBeInstanceOf(User)
                expect(cache.size).toBe(0)
            } finally {
                delete (globalThis as unknown as { __rootRpcGetContext?: unknown }).__rootRpcGetContext
            }
        })
    })

    describe('toJSON / fromWire / brand', () => {
        it('сериализует record как entityName и восстанавливает источник', () => {
            const queryMapper = (query: Query): unknown => query.toParams()
            defineFunction('ServiceTest/queryMapper', queryMapper)

            const service = new Service<UserData>({
                endpoint: 'Users',
                keyProperty: 'id',
                record: User,
                itemsProperty: 'list',
                recordProperty: 'row',
                queryMapper,
            })

            const wire = service.toJSON()
            expect(wire).toEqual({
                _type: 'service',
                options: {
                    endpoint: 'Users',
                    keyProperty: 'id',
                    record: 'ServiceTestUser',
                    itemsProperty: 'list',
                    recordProperty: 'row',
                    queryMapper: 'ServiceTest/queryMapper',
                },
            })
            expect(isWireService(wire)).toBe(true)
            expect(Service.isWire(wire)).toBe(true)

            const restored = Service.fromWire<UserData>(wire)
            expect(restored).toBeInstanceOf(Service)
            expect(restored.getKeyProperty()).toBe('id')
            expect(restored.toJSON()).toEqual(wire)
        })

        it('toJSON бросает TustenError для незарегистрированного маппера', () => {
            const service = new Service({ endpoint: 'Users', queryMapper: (query) => query.toParams() })
            expect(() => service.toJSON()).toThrow(TustenError)
        })

        it('fromWire проверяет маркер', () => {
            expect(() => Service.fromWire({ _type: 'nope' } as unknown as SerializedService)).toThrow(TustenError)
        })

        it('isService видит бренд', () => {
            expect(isService(new Service({ endpoint: 'Users' }))).toBe(true)
            expect(isService({ endpoint: 'Users' })).toBe(false)
        })
    })
})
