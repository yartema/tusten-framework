import { describe, expect, it } from 'vitest'
import { isQuery, isRecord, isRecordSet } from '../../../packages/tusten/src/entity/guards'
import { registerRpcType } from '../../../packages/tusten/src/server/rpc-types'
import { validateRpcParams, validateRpcResult } from '../../../packages/tusten/src/server/rpc-validate'
import type { RpcParameterDoc, RpcTypeDoc } from '../../../packages/tusten/src/types'

/**
 * Описание параметра.
 *
 * @param name имя.
 * @param type тип.
 * @param extra дополнительные поля.
 * @returns параметр.
 */
function param(name: string, type: RpcTypeDoc, extra: Partial<RpcParameterDoc> = {}): RpcParameterDoc {
    return { name, type, ...extra }
}

describe('rpc-validate', () => {
    describe('validateRpcParams', () => {
        it('валидирует примитивы и вложенные поля', () => {
            const docs: RpcParameterDoc[] = [
                param('Id', { kind: 'uuid' }),
                param('Params', {
                    kind: 'object',
                    fields: [
                        param('lite', { kind: 'boolean' }, { required: false }),
                        param('style_id', { kind: 'integer', size: 64 }, { required: false }),
                    ],
                }),
            ]

            const { value, issues } = validateRpcParams(
                docs,
                { Id: 'df56a420-8ade-413d-9a3b-d9ea82702f0e', Params: { lite: true, style_id: 10 } },
                {},
            )
            expect(issues).toEqual([])
            expect(value).toEqual({ Id: 'df56a420-8ade-413d-9a3b-d9ea82702f0e', Params: { lite: true, style_id: 10 } })
        })

        it('сообщает required и путь', () => {
            const docs: RpcParameterDoc[] = [
                param('Params', {
                    kind: 'object',
                    fields: [param('style_id', { kind: 'integer', size: 64 })],
                }),
            ]
            const { issues } = validateRpcParams(docs, { Params: {} }, {})
            expect(issues).toHaveLength(1)
            expect(issues[0]).toMatchObject({
                path: 'Params.style_id',
                code: 'required',
                expected: 'INTEGER',
            })
        })

        it('сообщает invalid_type с примером из спецификации', () => {
            const docs: RpcParameterDoc[] = [
                param('Params', {
                    kind: 'object',
                    fields: [param('style_id', { kind: 'integer', size: 64 })],
                }),
            ]
            const { issues } = validateRpcParams(docs, { Params: { style_id: 'x' } }, {})
            expect(issues[0]).toMatchObject({
                path: 'Params.style_id',
                code: 'invalid_type',
                expected: 'INT64',
                received: 'string',
            })
        })

        it('строит путь внутри массива', () => {
            const docs: RpcParameterDoc[] = [
                param('items', {
                    kind: 'array',
                    items: {
                        kind: 'object',
                        fields: [param('id', { kind: 'uuid' })],
                    },
                }),
            ]
            const { issues } = validateRpcParams(docs, { items: [{ id: 'bad' }] }, {})
            expect(issues[0].path).toBe('items[0].id')
        })

        it('применяет default для отсутствующего необязательного параметра', () => {
            const docs = [param('limit', { kind: 'integer' }, { required: false, default: 25 })]
            const { value, issues } = validateRpcParams(docs, {}, {})
            expect(issues).toEqual([])
            expect(value).toEqual({ limit: 25 })
        })

        it('strip по умолчанию, reject по additional', () => {
            const stripDocs = [
                param('Params', {
                    kind: 'object',
                    fields: [param('lite', { kind: 'boolean' })],
                }),
            ]
            expect(validateRpcParams(stripDocs, { Params: { lite: true, extra: 1 } }, {}).value).toEqual({
                Params: { lite: true },
            })

            const rejectDocs = [
                param('Params', {
                    kind: 'object',
                    additional: 'reject',
                    fields: [param('lite', { kind: 'boolean' })],
                }),
            ]
            const rejected = validateRpcParams(rejectDocs, { Params: { lite: true, extra: 1 } }, {})
            expect(rejected.issues[0]).toMatchObject({ path: 'Params.extra', code: 'unknown_field' })
        })

        it('allow сохраняет неизвестные поля', () => {
            const docs = [
                param('Params', {
                    kind: 'object',
                    additional: 'allow',
                    fields: [param('lite', { kind: 'boolean' })],
                }),
            ]
            expect(validateRpcParams(docs, { Params: { lite: true, extra: 1 } }, {}).value).toEqual({
                Params: { lite: true, extra: 1 },
            })
        })

        it('оживляет record/recordset/query', () => {
            const docs = [
                param('user', { kind: 'record', entity: 'User' }),
                param('users', { kind: 'recordset', entity: 'User' }),
                param('query', { kind: 'query' }),
            ]
            const { value, issues } = validateRpcParams(
                docs,
                {
                    user: { id: 1 },
                    users: [{ id: 1 }, { id: 2 }],
                    query: { limit: 10 },
                },
                {},
            )

            expect(issues).toEqual([])
            const result = value as { user: unknown; users: unknown; query: unknown }
            expect(isRecord(result.user)).toBe(true)
            expect(isRecordSet(result.users)).toBe(true)
            expect(isQuery(result.query)).toBe(true)
        })

        it('проверяет union/enum/literal/uuid/date', () => {
            const docs = [
                param('union', { kind: 'union', variants: [{ kind: 'string' }, { kind: 'integer' }] }),
                param('enum', { kind: 'enum', values: ['a', 'b'] }),
                param('literal', { kind: 'literal', value: 'x' }),
                param('date', { kind: 'date' }),
            ]
            expect(
                validateRpcParams(docs, { union: 1, enum: 'a', literal: 'x', date: '2026-12-05' }, {}).issues,
            ).toEqual([])

            const bad = validateRpcParams(docs, { union: true, enum: 'c', literal: 'y', date: '05.12.2026' }, {})
            expect(bad.issues.map((issue) => issue.code)).toEqual([
                'invalid_type',
                'invalid_enum',
                'invalid_literal',
                'invalid_type',
            ])
        })

        it('разрешает ref из namedTypes', () => {
            const docs = [param('user', { kind: 'ref', name: 'User' })]
            const types: Record<string, RpcTypeDoc> = {
                User: { kind: 'object', fields: [param('id', { kind: 'uuid' })] },
            }
            expect(
                validateRpcParams(docs, { user: { id: 'df56a420-8ade-413d-9a3b-d9ea82702f0e' } }, types).issues,
            ).toEqual([])
        })

        it('прикладной тип без validate ведёт себя как unknown (JSON-safe)', () => {
            registerRpcType({ kind: 'jsonish' })
            const docs = [param('value', { kind: 'jsonish' } as never)]
            expect(validateRpcParams(docs, { value: { ok: true } }, {}).issues).toEqual([])
            expect(validateRpcParams(docs, { value: { fn: () => null } }, {}).issues[0]).toMatchObject({
                path: 'value',
                code: 'invalid_type',
                expected: 'JSON',
            })
        })

        it('вызывает validate зарегистрированного прикладного типа', () => {
            registerRpcType({
                kind: 'positive',
                validate(value, ctx) {
                    if (typeof value === 'number' && value > 0) return
                    return [
                        {
                            path: ctx.path,
                            code: 'invalid_type',
                            expected: 'POSITIVE',
                            received: typeof value,
                            message: 'Ожидалось положительное число',
                        },
                    ]
                },
            })

            const docs = [param('amount', { kind: 'positive' } as never)]
            expect(validateRpcParams(docs, { amount: 5 }, {}).issues).toEqual([])
            expect(validateRpcParams(docs, { amount: -1 }, {}).issues[0].expected).toBe('POSITIVE')
        })
    })

    describe('validateRpcResult', () => {
        it('проверяет объект результата', () => {
            const result = {
                type: {
                    kind: 'object',
                    fields: [
                        { name: 'count', type: { kind: 'integer' } },
                        { name: 'name', type: { kind: 'string' } },
                    ],
                },
            } satisfies { type: RpcTypeDoc }

            expect(validateRpcResult(result, { count: 1, name: 'x' }, {})).toEqual([])
            expect(validateRpcResult(result, { count: '1' }, {})[0]).toMatchObject({
                path: '$result.count',
                code: 'invalid_type',
            })
        })

        it('не требует поля первой записи Record', () => {
            const result = {
                type: {
                    kind: 'record',
                    entity: 'User',
                    fields: [{ name: 'id', type: { kind: 'uuid' } }],
                },
            } satisfies { type: RpcTypeDoc }

            expect(validateRpcResult(result, { name: 'без id' }, {})).toEqual([])
        })
    })
})
