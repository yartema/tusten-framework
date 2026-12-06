// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Service } from '../../../../packages/tusten/src/client/rpc/Service'
import {
    Query,
    Record,
    RecordSet,
    defineRecord,
    isQuery,
    isRecord,
    isRecordSet,
} from '../../../../packages/tusten/src/entity'
import { clearEntityRegistry } from '../../../../packages/tusten/src/entity/registry'
import type { WireRecord, WireRecordSet } from '../../../../packages/tusten/src/entity/wire'

interface UserData {
    id: number
    name: string
}

class User extends Record<UserData> {
    static readonly entityName = 'CodecServiceUser'

    protected readonly _keyProperty = 'id'
}

/**
 * @param result результат JSON-RPC.
 * @returns успешный ответ.
 */
function rpcOk(result: unknown): Response {
    return new Response(JSON.stringify({ jsonrpc: '2.0', result, id: 1 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
    })
}

/**
 * @returns wire-запись пользователя.
 */
function userWire(): WireRecord {
    return {
        _type: 'record',
        _entity: 'CodecServiceUser',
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
        _record: 'CodecServiceUser',
        d: [[1, 'John']],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'name', t: 'Строка' },
        ],
        meta: { total: 1 },
    }
}

describe('Service: JSON-RPC codec', () => {
    let fetchMock: ReturnType<typeof vi.fn>

    beforeEach(() => {
        fetchMock = vi.fn()
        vi.stubGlobal('fetch', fetchMock)
        Service.invalidateAll()
        clearEntityRegistry()
        defineRecord(User)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
        Service.invalidateAll()
        clearEntityRegistry()
    })

    it('call сериализует live Query в params', async () => {
        fetchMock.mockImplementation(async () => rpcOk([]))
        const service = new Service({ endpoint: 'Users' })

        await service.call('List', new Query().eq('name', 'John').limit(5))

        const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
        expect(body.params).toEqual({
            _type: 'query',
            filter: { field: 'name', op: 'eq', value: 'John' },
            orderBy: [],
            limit: 5,
            offset: 0,
            meta: {},
        })
    })

    it('callRaw сериализует params, но не оживляет результат', async () => {
        fetchMock.mockImplementation(async () => rpcOk(usersWire()))
        const service = new Service<UserData>({ endpoint: 'Users', record: User })

        const response = await service.callRaw('List', new Query().eq('name', 'John'))
        const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
        expect(body.params._type).toBe('query')

        const data = (await response.json()) as { result: WireRecordSet }
        expect(RecordSet.isWire(data.result)).toBe(true)
        expect(isRecordSet(data.result)).toBe(false)
    })

    it('call оживляет wire-запись и вложенные маркеры', async () => {
        fetchMock.mockImplementation(async () =>
            rpcOk({
                item: userWire(),
                query: new Query().eq('name', 'John').toJSON(),
            }),
        )
        const service = new Service<UserData>({ endpoint: 'Users', record: User, keyProperty: 'id' })

        const value = await service.call<{ item: Record<UserData>; query: Query }>('Info')

        expect(isRecord(value.item)).toBe(true)
        expect(value.item).toBeInstanceOf(User)
        expect(value.item.get('name')).toBe('John')
        expect(isQuery(value.query)).toBe(true)
        expect(value.query.getWhere()).toEqual({ field: 'name', op: 'eq', value: 'John' })
    })

    it('call оживляет вложенную запись в plain-контейнере классом сервиса', async () => {
        fetchMock.mockImplementation(async () => rpcOk({ item: { ...userWire(), _entity: undefined } }))
        const service = new Service<UserData>({ endpoint: 'Users', record: User, keyProperty: 'id' })

        const value = await service.call<{ item: Record<UserData> }>('Info')

        expect(value.item).toBeInstanceOf(User)
        expect(value.item.get('name')).toBe('John')
    })

    it('ключ кэша строится по сериализованным params', async () => {
        fetchMock.mockImplementation(async () => rpcOk(usersWire()))
        const service = new Service<UserData>({
            endpoint: 'Users',
            record: User,
            keyProperty: 'id',
            cache: 30_000,
        })

        const first = await service.call<RecordSet<UserData>>('List', new Query().eq('name', 'John'))
        const second = await service.call<RecordSet<UserData>>('List', new Query().eq('name', 'John'))

        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(first).not.toBe(second)
        expect(second.at(0)).toBeInstanceOf(User)
        expect(second.at(0)?.get('name')).toBe('John')
    })

    it('invalidate по live Query попадает в тот же ключ кэша', async () => {
        fetchMock.mockImplementation(async () => rpcOk(usersWire()))
        const service = new Service<UserData>({
            endpoint: 'Users',
            record: User,
            keyProperty: 'id',
            cache: 30_000,
        })

        await service.call('List', new Query().eq('name', 'John'))
        service.invalidate('List', new Query().eq('name', 'John'))
        await service.call('List', new Query().eq('name', 'John'))

        expect(fetchMock).toHaveBeenCalledTimes(2)
    })
})
