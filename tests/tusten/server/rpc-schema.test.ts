import { describe, expect, it } from 'vitest'
import { TustenError } from '../../../packages/tusten/src/core/errors'
import { normalizeRpcObject } from '../../../packages/tusten/src/server/rpc-schema'
import { registerRpcType } from '../../../packages/tusten/src/server/rpc-types'
import type { RpcObjectDefinition } from '../../../packages/tusten/src/types'

/**
 * Минимальный handler.
 *
 * @returns `ok`.
 */
const ok = async (): Promise<string> => 'ok'

describe('rpc-schema', () => {
    describe('normalizeRpcObject', () => {
        it('поддерживает новый array-формат и alias', () => {
            const def: RpcObjectDefinition = {
                name: 'User',
                aliasName: 'UserAlias',
                comment: 'Пользователь',
                methods: [
                    {
                        name: 'User.Read',
                        aliasName: 'User.Get',
                        isService: true,
                        comment: 'Читает',
                        params: [{ name: 'id', type: { kind: 'uuid' } }],
                        result: { type: { kind: 'record', entity: 'User' } },
                        handler: ok,
                    },
                ],
            }

            const normalized = normalizeRpcObject(def)
            expect(normalized.comment).toBe('Пользователь')
            expect(normalized.methods).toHaveLength(1)
            expect(normalized.methods[0].fullName).toBe('User.Read')
            expect(normalized.methods[0].methodName).toBe('Read')
            expect(normalized.methods[0].aliases).toEqual(['User.Get'])
            expect(normalized.methods[0].isService).toBe(true)
        })

        it('поддерживает legacy record и legacy description/internal', () => {
            const normalized = normalizeRpcObject({
                name: 'Users',
                description: 'Пользователи',
                methods: {
                    List: { description: 'Список', internal: true, handler: ok },
                },
            })
            expect(normalized.comment).toBe('Пользователи')
            expect(normalized.methods[0].fullName).toBe('Users.List')
            expect(normalized.methods[0].isService).toBe(true)
        })

        it('бросает, если полное имя метода не принадлежит объекту', () => {
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    methods: [{ name: 'Staff.List', handler: ok }],
                }),
            ).toThrow(/must belong to object "Users"/)
        })

        it('бросает на дубль параметров', () => {
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    methods: [
                        {
                            name: 'Users.Read',
                            params: [
                                { name: 'id', type: { kind: 'uuid' } },
                                { name: 'id', type: { kind: 'uuid' } },
                            ],
                            handler: ok,
                        },
                    ],
                }),
            ).toThrow(/duplicate parameter "id"/)
        })

        it('бросает на незарегистрированный прикладной тип', () => {
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    methods: [
                        {
                            name: 'Users.Pay',
                            params: [{ name: 'amount', type: { kind: 'unknown-kind' } as never }],
                            handler: ok,
                        },
                    ],
                }),
            ).toThrow(/unknown type kind "unknown-kind"/)
        })

        it('принимает зарегистрированный прикладной тип', () => {
            registerRpcType({ kind: 'money' })
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    methods: [
                        {
                            name: 'Users.Pay',
                            params: [{ name: 'amount', type: { kind: 'money', currency: 'RUB' } as never }],
                            handler: ok,
                        },
                    ],
                }),
            ).not.toThrow()
        })

        it('разрешает ref из types объекта', () => {
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    types: { User: { kind: 'object', fields: [{ name: 'id', type: { kind: 'uuid' } }] } },
                    methods: [
                        {
                            name: 'Users.Read',
                            result: { type: { kind: 'ref', name: 'User' } },
                            handler: ok,
                        },
                    ],
                }),
            ).not.toThrow()
        })

        it('бросает на неразрешённый ref', () => {
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    methods: [{ name: 'Users.Read', result: { type: { kind: 'ref', name: 'Missing' } }, handler: ok }],
                }),
            ).toThrow(/unresolved type ref "Missing"/)
        })

        it('проверяет JSON-safety meta', () => {
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    meta: { fn: () => null } as never,
                    methods: { Ping: { handler: ok } },
                }),
            ).toThrow(TustenError)
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    methods: { Ping: { handler: ok, meta: { value: undefined } } },
                }),
            ).toThrow(/undefined is not allowed/)
        })

        it('разрешает повторную ссылку в meta (не цикл)', () => {
            const shared = { value: 1 }
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    meta: { first: shared, second: shared },
                    methods: { Ping: { handler: ok } },
                }),
            ).not.toThrow()
        })

        it('бросает на цикл в meta', () => {
            const meta: Record<string, unknown> = {}
            meta.self = meta
            expect(() =>
                normalizeRpcObject({
                    name: 'Users',
                    meta,
                    methods: { Ping: { handler: ok } },
                }),
            ).toThrow(/cyclic reference/)
        })

        it('бросает на смешение alias объекта с другим именем', () => {
            expect(() => normalizeRpcObject({ name: 'Users', aliasName: 'Users', methods: {} })).toThrow(
                /aliasName must differ/,
            )
        })
    })
})
