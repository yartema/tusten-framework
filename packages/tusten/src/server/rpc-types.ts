import { TustenError } from '../core/errors'
import type { RpcTypeDoc, RpcTypeHandler } from '../types'

/**
 * Встроенные `kind` из `RpcKnownTypeDoc`.
 *
 * Прикладной `kind`, которого нет в наборе, обязан быть зарегистрирован
 * через `registerRpcType`, иначе страница `/rpc` и валидатор разойдутся.
 */
export const BUILTIN_RPC_TYPE_KINDS = new Set<string>([
    'string',
    'integer',
    'number',
    'boolean',
    'uuid',
    'date',
    'datetime',
    'time',
    'null',
    'json',
    'unknown',
    'literal',
    'enum',
    'object',
    'array',
    'record',
    'recordset',
    'query',
    'ref',
    'union',
])

/** Зарегистрированные прикладные типы. */
const typeHandlers = new Map<string, RpcTypeHandler>()

/**
 * Регистрирует runtime-поведение прикладного типа из `RpcTypeExtensions`.
 *
 * Если у типа нет `validate`, он ведёт себя как `unknown` (проверяется
 * только JSON-safe значение). Повторная регистрация того же `kind` —
 * `TustenError`: иначе поведение зависело бы от порядка импортов.
 *
 * @param handler обработчик.
 * @throws {TustenError} при невалидном/занятом `kind`.
 */
export function registerRpcType(handler: RpcTypeHandler): void {
    if (!handler || typeof handler !== 'object' || typeof handler.kind !== 'string' || !handler.kind) {
        throw new TustenError('registerRpcType: "kind" must be a non-empty string')
    }
    if (BUILTIN_RPC_TYPE_KINDS.has(handler.kind)) {
        throw new TustenError(`registerRpcType: "${handler.kind}" is a built-in RPC type`)
    }
    if (typeHandlers.has(handler.kind)) {
        throw new TustenError(`registerRpcType: "${handler.kind}" is already registered`)
    }
    typeHandlers.set(handler.kind, handler)
}

/**
 * Обработчик прикладного типа.
 *
 * @param kind `kind` типа.
 * @returns обработчик или `undefined`.
 */
export function getRpcTypeHandler(kind: string): RpcTypeHandler | undefined {
    return typeHandlers.get(kind)
}

/**
 * Сбрасывает реестр прикладных типов (для тестов).
 *
 * @internal
 */
export function __resetRpcTypes(): void {
    typeHandlers.clear()
}

/**
 * Проверяет, что `kind` поддерживается (`builtin` или зарегистрирован).
 *
 * @param kind `kind` типа.
 * @returns `true`, если тип известен.
 */
export function isRpcTypeKindKnown(kind: string): boolean {
    return BUILTIN_RPC_TYPE_KINDS.has(kind) || typeHandlers.has(kind)
}

/**
 * Нормализует описание типа для `ctx.describe()`.
 *
 * Для прикладного типа вызывается `handler.describe` (если задан), затем
 * результат рекурсивно нормализуется. Встроенные структуры клонируются,
 * чтобы `ctx.describe()` не отдавал ссылки на исходный `*.meta.ts`.
 *
 * @param type описание типа.
 * @returns JSON-safe описание.
 */
export function describeRpcTypeDoc(type: RpcTypeDoc): RpcTypeDoc {
    if (!type || typeof type !== 'object') return type

    const kind = (type as { kind?: unknown }).kind
    if (typeof kind !== 'string') return type

    const custom = typeHandlers.get(kind)
    if (custom) {
        return custom.describe ? (custom.describe(type) as RpcTypeDoc) : type
    }

    switch (kind) {
        case 'object':
            return {
                ...(type as Extract<RpcTypeDoc, { kind: 'object' }>),
                fields: (type as Extract<RpcTypeDoc, { kind: 'object' }>).fields.map((field) => ({
                    ...field,
                    type: describeRpcTypeDoc(field.type),
                })),
            }
        case 'array':
            return {
                ...(type as Extract<RpcTypeDoc, { kind: 'array' }>),
                items: describeRpcTypeDoc((type as Extract<RpcTypeDoc, { kind: 'array' }>).items),
            }
        case 'record':
        case 'recordset': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'record' | 'recordset' }>
            const next: Record<string, unknown> = { ...doc }
            if (doc.fields) {
                next.fields = doc.fields.map((field) => ({ ...field, type: describeRpcTypeDoc(field.type) }))
            }
            if (kind === 'recordset') {
                const meta = (doc as Extract<RpcTypeDoc, { kind: 'recordset' }>).meta
                if (meta) {
                    next.meta = meta.map((field) => ({ ...field, type: describeRpcTypeDoc(field.type) }))
                }
            }
            return next as RpcTypeDoc
        }
        case 'union':
            return {
                ...(type as Extract<RpcTypeDoc, { kind: 'union' }>),
                variants: (type as Extract<RpcTypeDoc, { kind: 'union' }>).variants.map((variant) =>
                    describeRpcTypeDoc(variant),
                ),
            }
        default:
            return { ...(type as object) } as RpcTypeDoc
    }
}
