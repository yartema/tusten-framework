import { describe, expect, it, vi } from 'vitest'
import { executeRpcMethod } from '../../../packages/tusten/src/server/rpc-hooks'
import type { RpcContext, RpcMethodDefinition } from '../../../packages/tusten/src/types'

/**
 * Минимальный RpcContext.
 *
 * @returns контекст.
 */
function makeCtx(): RpcContext {
    return {} as RpcContext
}

describe('rpc-hooks', () => {
    it('выполняет before в порядке объявления, after — в обратном', async () => {
        const order: string[] = []
        const method: RpcMethodDefinition<{ value: number }, string> = {
            before: [
                async () => {
                    order.push('before:1')
                },
                async () => {
                    order.push('before:2')
                },
            ],
            after: [
                async () => {
                    order.push('after:1')
                },
                async () => {
                    order.push('after:2')
                },
            ],
            handler: async () => {
                order.push('handler')
                return 'ok'
            },
        }

        const result = await executeRpcMethod('Obj.Method', method, { value: 1 }, makeCtx())
        expect(result).toBe('ok')
        expect(order).toEqual(['before:1', 'before:2', 'handler', 'after:2', 'after:1'])
    })

    it('before может изменить params', async () => {
        const method: RpcMethodDefinition<{ value: number }, { received: number }> = {
            before: ({ params }) => {
                params.value += 1
            },
            handler: async (params) => ({ received: params.value }),
        }
        expect(await executeRpcMethod('Obj.Method', method, { value: 1 }, makeCtx())).toEqual({ received: 2 })
    })

    it('after может изменить result', async () => {
        const method: RpcMethodDefinition<unknown, { value: number }> = {
            after: (hook) => {
                if (hook.result) hook.result.value += 1
            },
            handler: async () => ({ value: 1 }),
        }
        expect(await executeRpcMethod('Obj.Method', method, {}, makeCtx())).toEqual({ value: 2 })
    })

    it('ошибка before не вызывает handler, but after выполняется', async () => {
        const handler = vi.fn(async () => 'ok')
        const after = vi.fn(async () => undefined)
        const method: RpcMethodDefinition = {
            before: [
                async () => {
                    throw new Error('before failed')
                },
                async () => {
                    throw new Error('second before must not run')
                },
            ],
            after,
            handler,
        }

        await expect(executeRpcMethod('Obj.Method', method, {}, makeCtx())).rejects.toThrow('before failed')
        expect(handler).not.toHaveBeenCalled()
        expect(after).toHaveBeenCalledTimes(1)
    })

    it('ошибка handler вызывает after и сохраняет исходную ошибку', async () => {
        const after = vi.fn(async () => undefined)
        const method: RpcMethodDefinition = {
            after,
            handler: async () => {
                throw new Error('handler failed')
            },
        }

        await expect(executeRpcMethod('Obj.Method', method, {}, makeCtx())).rejects.toThrow('handler failed')
        expect(after).toHaveBeenCalledTimes(1)
    })

    it('ошибка after становится ошибкой вызова, если handler успешен', async () => {
        const method: RpcMethodDefinition = {
            after: async () => {
                throw new Error('after failed')
            },
            handler: async () => 'ok',
        }

        await expect(executeRpcMethod('Obj.Method', method, {}, makeCtx())).rejects.toThrow('after failed')
    })

    it('ошибка after не перекрывает ошибку handler', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const method: RpcMethodDefinition = {
            after: async () => {
                throw new Error('after failed')
            },
            handler: async () => {
                throw new Error('handler failed')
            },
        }

        await expect(executeRpcMethod('Obj.Method', method, {}, makeCtx())).rejects.toThrow('handler failed')
        expect(consoleError).toHaveBeenCalled()
        consoleError.mockRestore()
    })

    it('before/after получают state, startedAt и durationMs', async () => {
        let seenState: unknown
        let seenDuration: number | undefined
        const method: RpcMethodDefinition = {
            before: ({ state }) => {
                state.marker = 'x'
            },
            after: ({ state, durationMs }) => {
                seenState = state.marker
                seenDuration = durationMs
            },
            handler: async () => 'ok',
        }

        await executeRpcMethod('Obj.Method', method, {}, makeCtx())
        expect(seenState).toBe('x')
        expect(typeof seenDuration).toBe('number')
    })
})
