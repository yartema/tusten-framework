import { defineObject } from '@tusten/core/server'
import type { RpcContext } from '@tusten/core/server'

/**
 * Объект БЛ "System" — ping, health и описание реестра.
 */
export default defineObject({
    name: 'System',
    comment: 'Служебные методы',
    methods: [
        {
            name: 'System.Ping',
            aliasName: 'System.Health',
            comment: 'Возвращает pong + requestId',
            result: {
                type: {
                    kind: 'object',
                    fields: [
                        { name: 'pong', type: { kind: 'boolean' } },
                        { name: 'requestId', type: { kind: 'string' } },
                    ],
                },
            },
            handler: async (_params: unknown, ctx: RpcContext) => ({
                pong: true,
                requestId: ctx.requestId,
            }),
        },
        {
            name: 'System.Describe',
            comment: 'Возвращает описание всех RPC-объектов и методов',
            result: { type: { kind: 'json' } },
            handler: async (_params: unknown, ctx: RpcContext) => ctx.describe(),
        },
    ],
})
