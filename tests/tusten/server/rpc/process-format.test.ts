import { describe, expect, it, vi } from 'vitest'
import { ERROR_CODES, processOne } from '../../../../packages/tusten/src/server/rpc/process'
import { RpcRegistry } from '../../../../packages/tusten/src/server/rpc-registry'
import type { JsonRpcResponse } from '../../../../packages/tusten/src/server/rpc/process'

/**
 * Строит JSON-RPC запрос.
 *
 * @param method имя.
 * @param params параметры.
 * @returns payload.
 */
function request(method: string, params?: unknown): Record<string, unknown> {
    return { jsonrpc: '2.0', method, id: 1, params }
}

describe('processOne — новый формат RPC', () => {
    it('валидирует docs-параметры и отдаёт issues -32602', async () => {
        const registry = new RpcRegistry()
        registry.add({
            name: 'Users',
            methods: [
                {
                    name: 'Users.Read',
                    params: [{ name: 'id', type: { kind: 'uuid' } }],
                    handler: async () => 'ok',
                },
            ],
        })

        const res = (await processOne(request('Users.Read', { id: 'bad' }), 1, registry, 'req', {})) as JsonRpcResponse
        expect(res.error?.code).toBe(ERROR_CODES.INVALID_PARAMS)
        expect(res.error?.data).toEqual([
            expect.objectContaining({ path: 'id', code: 'invalid_type', expected: 'UUID', received: 'string' }),
        ])
    })

    it('работает через alias объекта и метода', async () => {
        const registry = new RpcRegistry()
        registry.add({
            name: 'User',
            aliasName: 'UserAlias',
            methods: [
                {
                    name: 'User.Read',
                    aliasName: 'User.Get',
                    handler: async () => 'read',
                },
            ],
        })

        for (const method of ['User.Read', 'User.Get', 'UserAlias.Read']) {
            const res = (await processOne(request(method), 1, registry, 'req', {})) as JsonRpcResponse
            expect(res.error).toBeUndefined()
            expect(res.result).toBe('read')
        }
    })

    it('isService закрывает метод снаружи, но ctx.call вызывает', async () => {
        const registry = new RpcRegistry()
        registry.add({
            name: 'Users',
            methods: [
                { name: 'Users.Secret', isService: true, handler: async () => 'secret' },
                { name: 'Users.Reveal', handler: async (_p, ctx) => ctx.call('Users.Secret') },
            ],
        })

        const external = (await processOne(request('Users.Secret'), 1, registry, 'req', {})) as JsonRpcResponse
        expect(external.error?.code).toBe(ERROR_CODES.METHOD_NOT_FOUND)

        const internal = (await processOne(request('Users.Reveal'), 1, registry, 'req', {})) as JsonRpcResponse
        expect(internal.error).toBeUndefined()
        expect(internal.result).toBe('secret')
    })

    it('вызывает хуки для внешнего вызова', async () => {
        const order: string[] = []
        const registry = new RpcRegistry()
        registry.add({
            name: 'Users',
            methods: [
                {
                    name: 'Users.Run',
                    before: async () => {
                        order.push('before')
                    },
                    after: async () => {
                        order.push('after')
                    },
                    handler: async () => {
                        order.push('handler')
                        return 'ok'
                    },
                },
            ],
        })

        await processOne(request('Users.Run'), 1, registry, 'req', {})
        expect(order).toEqual(['before', 'handler', 'after'])
    })

    it('ctx.call тоже вызывает хуки', async () => {
        const order: string[] = []
        const registry = new RpcRegistry()
        registry.add({
            name: 'Users',
            methods: [
                {
                    name: 'Users.Nested',
                    before: async () => {
                        order.push('nested-before')
                    },
                    after: async () => {
                        order.push('nested-after')
                    },
                    handler: async () => 'nested',
                },
                {
                    name: 'Users.Outer',
                    handler: async (_p, ctx) => {
                        order.push('outer-handler')
                        return ctx.call('Users.Nested')
                    },
                },
            ],
        })

        const res = (await processOne(request('Users.Outer'), 1, registry, 'req', {})) as JsonRpcResponse
        expect(res.result).toBe('nested')
        expect(order).toEqual(['outer-handler', 'nested-before', 'nested-after'])
    })

    it('after может изменить result до сериализации', async () => {
        const registry = new RpcRegistry()
        registry.add({
            name: 'Users',
            methods: [
                {
                    name: 'Users.Run',
                    after: (hook) => {
                        hook.result = { value: 2 }
                    },
                    handler: async () => ({ value: 1 }),
                },
            ],
        })

        const res = (await processOne(request('Users.Run'), 1, registry, 'req', {})) as JsonRpcResponse
        expect(res.result).toEqual({ value: 2 })
    })

    it('ctx.describe() не даёт contract mismatch для json-результата', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const registry = new RpcRegistry()
        registry.add({
            name: 'System',
            methods: [
                {
                    name: 'System.Describe',
                    result: { type: { kind: 'json' } },
                    handler: async (_p, ctx) => ctx.describe(),
                },
            ],
        })
        registry.add({
            name: 'Users',
            methods: [
                {
                    name: 'Users.List',
                    result: { type: { kind: 'recordset', entity: 'User' } },
                    handler: async () => [],
                },
            ],
        })

        const res = (await processOne(request('System.Describe'), 1, registry, 'req', {})) as JsonRpcResponse
        expect(res.error).toBeUndefined()
        expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('RPC contract mismatch'), expect.anything())
        warn.mockRestore()
    })

    it('хуки не вызываются при ошибке auth', async () => {
        const before = vi.fn(async () => undefined)
        const registry = new RpcRegistry()
        registry.add({
            name: 'Users',
            methods: [
                {
                    name: 'Users.Run',
                    auth: true,
                    before,
                    handler: async () => 'ok',
                },
            ],
        })

        const res = (await processOne(request('Users.Run'), 1, registry, 'req', {})) as JsonRpcResponse
        expect(res.error?.code).toBe(ERROR_CODES.UNAUTHORIZED)
        expect(before).not.toHaveBeenCalled()
    })
})
