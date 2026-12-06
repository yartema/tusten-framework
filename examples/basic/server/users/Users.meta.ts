import { Record as EntityRecord, RecordSet } from '@tusten/core'
import { defineObject } from '@tusten/core/server'
import type { RpcContext } from '@tusten/core/server'
import { DEFAULT_USERS_LIMIT, makeUser } from 'shared/users'
import type { User } from 'shared/users'

/** Параметры `Users.List`. */
interface UsersListParams {
    /** Фильтр по полям пользователя. */
    Filter?: Record<string, unknown>
    /** Пагинация. */
    Navigation?: { Limit?: number; Offset?: number }
}

/** Параметры `Users.Read`. */
interface UsersReadParams {
    /** Идентификатор пользователя. */
    id: number
}

/**
 * Объект БЛ "Users" — демонстрация нового формата описания RPC-методов.
 *
 * Источник данных — plain JSON (`makeUser`); handlers возвращают live
 * `Record`/`RecordSet`, поэтому в ответе едет wire.
 */
export default defineObject({
    name: 'Users',
    comment: 'Пользователи',
    meta: {
        responsible: 'tusten team',
        responsibleUuid: 'df56a420-8ade-413d-9a3b-d9ea82702f0e',
    },

    methods: [
        {
            name: 'Users.List',
            aliasName: 'Users.Query',
            comment: 'Список пользователей',
            meta: {
                accessMode: 1,
                accessibility: 'external_stable_api',
                cache: { enabled: true, lifetimeMs: 1000, forWhom: 'all' },
            },
            params: [
                {
                    name: 'Filter',
                    comment: 'Фильтр по полям пользователя',
                    required: false,
                    type: { kind: 'object', additional: 'allow', fields: [] },
                },
                {
                    name: 'Navigation',
                    comment: 'Пагинация',
                    required: false,
                    type: {
                        kind: 'object',
                        fields: [
                            {
                                name: 'Limit',
                                comment: 'Размер страницы',
                                required: false,
                                type: { kind: 'integer' },
                            },
                            {
                                name: 'Offset',
                                comment: 'Смещение',
                                required: false,
                                type: { kind: 'integer' },
                            },
                        ],
                    },
                },
            ],
            result: {
                type: {
                    kind: 'recordset',
                    entity: 'User',
                    fields: [
                        { name: 'id', comment: 'Идентификатор', type: { kind: 'integer' } },
                        { name: 'name', comment: 'Имя', type: { kind: 'string' } },
                    ],
                },
            },
            handler: async ({ Filter, Navigation }: UsersListParams): Promise<RecordSet<User>> => {
                const limit = Navigation?.Limit ?? DEFAULT_USERS_LIMIT
                const offset = Navigation?.Offset ?? 0
                const filter = Filter ?? {}

                const users = Array.from({ length: limit }, (_, i) => makeUser(offset + i + 1)).filter((user) =>
                    Object.entries(filter).every(([field, value]) => {
                        const current = user[field as keyof User]
                        return Array.isArray(value) ? value.includes(current) : current === value
                    }),
                )

                // Handler получает plain JSON, а возвращает live-коллекцию:
                // JSON-RPC сам отдаст её wire-представление клиенту.
                return RecordSet.fromArray<User>(users)
            },
        },
        {
            name: 'Users.Read',
            aliasName: 'Users.Get',
            comment: 'Один пользователь по id',
            before: ({ state }) => {
                state.startedAt = Date.now()
            },
            params: [
                {
                    name: 'id',
                    comment: 'Идентификатор пользователя',
                    type: { kind: 'integer', size: 64 },
                },
            ],
            result: {
                type: {
                    kind: 'record',
                    entity: 'User',
                    fields: [
                        { name: 'id', comment: 'Идентификатор', type: { kind: 'integer' } },
                        { name: 'name', comment: 'Имя', type: { kind: 'string' } },
                    ],
                },
            },
            handler: async ({ id }: UsersReadParams): Promise<EntityRecord<User>> =>
                EntityRecord.fromObject<User>(makeUser(id)),
        },
        {
            name: 'Users.Save',
            comment: 'Принимает Record/RecordSet (wire → live) и возвращает их обратно',
            params: [
                {
                    name: 'user',
                    comment: 'Одна запись',
                    type: { kind: 'record', entity: 'User' },
                },
                {
                    name: 'users',
                    comment: 'Коллекция записей',
                    type: { kind: 'recordset', entity: 'User' },
                },
            ],
            result: {
                type: {
                    kind: 'object',
                    fields: [
                        { name: 'user', type: { kind: 'record', entity: 'User' } },
                        { name: 'users', type: { kind: 'recordset', entity: 'User' } },
                    ],
                },
            },
            handler: async (params: { user: EntityRecord<User>; users: RecordSet<User> }) => ({
                user: params.user,
                users: params.users,
            }),
        },
        {
            name: 'Users.Count',
            comment: 'Считает пользователей через ctx.call',
            params: [
                {
                    name: 'limit',
                    comment: 'Размер страницы',
                    required: false,
                    type: { kind: 'integer' },
                },
            ],
            result: {
                type: {
                    kind: 'object',
                    fields: [{ name: 'count', type: { kind: 'integer' } }],
                },
            },
            handler: async ({ limit }: { limit?: number }, ctx: RpcContext) => {
                const users = await ctx.call<RecordSet<User>>('Users.List', { Navigation: { Limit: limit } })
                return { count: users.getCount() }
            },
        },
        {
            name: 'Users.Secret',
            isService: true,
            comment: 'Доступен только через ctx.call',
            result: {
                type: {
                    kind: 'object',
                    fields: [{ name: 'secret', type: { kind: 'integer' } }],
                },
            },
            handler: async () => ({ secret: 42 }),
        },
    ],
})
