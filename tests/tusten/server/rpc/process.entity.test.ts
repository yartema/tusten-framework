import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ERROR_CODES, processBody, processOne } from '../../../../packages/tusten/src/server/rpc/process'
import { RpcRegistry } from '../../../../packages/tusten/src/server/rpc-registry'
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
import type { RpcMethodDefinition, RpcObjectDefinition, RpcParamsSchema } from '../../../../packages/tusten/src/types'
import type { WireRecord, WireRecordSet } from '../../../../packages/tusten/src/entity/wire'

interface UserData {
    id: number
    name: string
}

class User extends Record<UserData> {
    static readonly entityName = 'ProcessUser'

    protected readonly _keyProperty = 'id'
}

/**
 * @returns wire-запись пользователя.
 */
function userWire(): WireRecord {
    return {
        _type: 'record',
        _entity: 'ProcessUser',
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
        _record: 'ProcessUser',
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

/**
 * @param methods методы объекта.
 * @returns реестр с объектом `Users`.
 */
function makeRegistry(methods: { [name: string]: RpcMethodDefinition<unknown, unknown> }): RpcRegistry {
    const reg = new RpcRegistry()
    const obj: RpcObjectDefinition = { name: 'Users', methods }
    reg.add(obj)
    return reg
}

/**
 * Схема, которая запоминает значение, пришедшее на валидацию.
 *
 * @param seen приёмник значения.
 * @returns схема.
 */
function captureSchema(seen: { value?: unknown }): RpcParamsSchema<unknown> {
    return {
        '~standard': {
            version: 1,
            vendor: 'test',
            validate: (value) => {
                seen.value = value
                return { value }
            },
        },
    }
}

/**
 * Схема, трансформирующая plain-params.
 *
 * @returns схема.
 */
function transformSchema(): RpcParamsSchema<unknown> {
    return {
        '~standard': {
            version: 1,
            vendor: 'test',
            validate: (value) => {
                const params = value as { limit: string }
                return { value: { limit: Number(params.limit) } }
            },
        },
    }
}

describe('processOne: entity codec', () => {
    beforeEach(() => {
        clearEntityRegistry()
        defineRecord(User)
    })

    afterEach(() => {
        clearEntityRegistry()
    })

    it('wire Record в params → live Record в handler', async () => {
        let received: unknown
        const reg = makeRegistry({
            Save: {
                handler: async (params: unknown) => {
                    received = (params as { user: unknown }).user
                    return null
                },
            },
        })

        const res = await processOne(
            { jsonrpc: '2.0', id: 1, method: 'Users.Save', params: { user: userWire() } },
            1,
            reg,
            'req',
            {},
        )

        expect(res.error).toBeUndefined()
        expect(isRecord(received)).toBe(true)
        expect(received).toBeInstanceOf(User)
        expect((received as User).get('name')).toBe('John')
    })

    it('wire RecordSet и Query в params → live в handler', async () => {
        let received: { set?: unknown; query?: unknown } = {}
        const reg = makeRegistry({
            Save: {
                handler: async (params: unknown) => {
                    received = params as { set?: unknown; query?: unknown }
                    return null
                },
            },
        })

        await processOne(
            {
                jsonrpc: '2.0',
                id: 1,
                method: 'Users.Save',
                params: {
                    set: usersWire(),
                    query: new Query().eq('name', 'John').toJSON(),
                },
            },
            1,
            reg,
            'req',
            {},
        )

        expect(isRecordSet(received.set)).toBe(true)
        expect((received.set as RecordSet<UserData>).at(0)).toBeInstanceOf(User)
        expect(isQuery(received.query)).toBe(true)
        expect((received.query as Query).getWhere()).toEqual({ field: 'name', op: 'eq', value: 'John' })
    })

    it('live Record/RecordSet в результате → wire в ответе', async () => {
        const reg = makeRegistry({
            Save: {
                handler: async () => ({
                    user: new User({ rawData: { id: 1, name: 'John' } }),
                    set: new RecordSet<UserData>({ record: User, rawData: [{ id: 2, name: 'Jane' }] }),
                    query: new Query().eq('name', 'Jane').limit(1),
                }),
            },
        })

        const res = await processOne({ jsonrpc: '2.0', id: 1, method: 'Users.Save', params: {} }, 1, reg, 'req', {})

        expect(res.error).toBeUndefined()
        const result = res.result as { user: WireRecord; set: WireRecordSet; query: { _type: string } }
        expect(result.user._type).toBe('record')
        expect(result.user.d).toEqual([1, 'John'])
        expect(result.set._type).toBe('recordset')
        expect(result.set._record).toBe('ProcessUser')
        expect(result.query._type).toBe('query')
    })

    it('схема видит plain-проекцию, handler получает live Record', async () => {
        const seen: { value?: unknown } = {}
        const received: { user?: unknown } = {}
        const reg = makeRegistry({
            Save: {
                params: captureSchema(seen),
                handler: async (params: unknown) => {
                    received.user = (params as { user: unknown }).user
                    return null
                },
            },
        })

        await processOne(
            { jsonrpc: '2.0', id: 1, method: 'Users.Save', params: { user: userWire() } },
            1,
            reg,
            'req',
            {},
        )

        expect(seen.value).toEqual({ user: { id: 1, name: 'John' } })
        expect(isRecord(received.user)).toBe(true)
        expect(received.user).toBeInstanceOf(User)
    })

    it('для plain-params схема по-прежнему трансформирует значение', async () => {
        let received: unknown
        const reg = makeRegistry({
            List: {
                params: transformSchema(),
                handler: async (params: unknown) => {
                    received = params
                    return null
                },
            },
        })

        await processOne({ jsonrpc: '2.0', id: 1, method: 'Users.List', params: { limit: '5' } }, 1, reg, 'req', {})

        expect(received).toEqual({ limit: 5 })
    })

    it('ctx.call оживляет wire-params и сериализует результат', async () => {
        const reg = new RpcRegistry()
        reg.add({
            name: 'Users',
            methods: {
                Inner: {
                    handler: async (params: unknown) => {
                        const user = (params as { user: Record<UserData> }).user
                        return {
                            live: isRecord(user) && user instanceof User,
                            name: user.get('name'),
                        }
                    },
                },
                Outer: {
                    handler: async (_params, ctx) => ctx.call('Users.Inner', { user: userWire() }),
                },
            },
        })

        const res = await processOne({ jsonrpc: '2.0', id: 1, method: 'Users.Outer' }, 1, reg, 'req', {})

        expect(res.result).toEqual({ live: true, name: 'John' })
    })

    it('batch: кодек применяется к каждому запросу', async () => {
        const reg = makeRegistry({
            Echo: {
                handler: async (params: unknown) => params,
            },
        })

        const res = (await processBody(
            [
                { jsonrpc: '2.0', id: 1, method: 'Users.Echo', params: { user: userWire() } },
                { jsonrpc: '2.0', id: 2, method: 'Users.Echo', params: { user: userWire() } },
            ],
            reg,
            'req',
            {},
        )) as Array<{ result: { user: WireRecord } }>

        expect(res).toHaveLength(2)
        expect(res[0].result.user._type).toBe('record')
        expect(res[1].result.user._type).toBe('record')
    })

    it('DataSet в params без схемы — -32602', async () => {
        const reg = makeRegistry({ Save: { handler: async () => null } })

        const res = await processOne(
            {
                jsonrpc: '2.0',
                id: 1,
                method: 'Users.Save',
                params: { data: { _type: 'dataset', rawData: {} } },
            },
            1,
            reg,
            'req',
            {},
        )

        expect(res.error?.code).toBe(ERROR_CODES.INVALID_PARAMS)
    })

    it('ошибка валидации по-прежнему -32602', async () => {
        const reg = makeRegistry({
            Save: {
                params: {
                    '~standard': {
                        version: 1,
                        vendor: 'test',
                        validate: () => ({ issues: [{ message: 'bad' }] }),
                    },
                },
                handler: async () => null,
            },
        })

        const res = await processOne(
            { jsonrpc: '2.0', id: 1, method: 'Users.Save', params: { user: userWire() } },
            1,
            reg,
            'req',
            {},
        )

        expect(res.error?.code).toBe(ERROR_CODES.INVALID_PARAMS)
    })
})
