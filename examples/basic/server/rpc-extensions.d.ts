/**
 * Прикладные расширения RPC-формата.
 *
 * `meta` попадает в `ctx.describe()` как есть, а TypeScript проверяет его по
 * этим интерфейсам. Прикладные типы (`RpcTypeExtensions`) требуют ещё
 * runtime-регистрации через `registerRpcType`.
 */
import '@tusten/core/server'

declare module '@tusten/core/server' {
    interface RpcObjectMeta {
        responsible?: string
        responsibleUuid?: string
    }

    interface RpcMethodMeta {
        accessMode?: 0 | 1 | 2
        accessibility?: 'external_stable_api' | 'external_unstable_api' | 'internal_api'
        alwaysPermitted?: boolean
        alwaysPermittedReason?: string
        callTimeoutMs?: number
        cache?: {
            enabled: boolean
            lifetimeMs?: number
            forWhom?: 'all' | 'user' | 'session'
        }
        errors?: Array<{
            code: string | number
            message: string
            when?: string
        }>
    }

    interface RpcTypeExtensions {
        money: {
            kind: 'money'
            currency: string
            precision?: number
        }
        phone: {
            kind: 'phone'
            country?: string
        }
    }
}
