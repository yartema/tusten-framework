import { TustenError } from '../../core/errors'
import { reviveValue, serializeValue, toPlainValue } from '../../entity/codec'
import { isDataSet, isMemory, isQuery, isRecord, isRecordSet, isService } from '../../entity/guards'
import { getWireType } from '../../entity/registry'
import { isObjectValue } from '../../entity/wire'
import type { RpcRegisteredMethod, RpcRegistry } from '../rpc-registry'
import type { RpcContext, RpcMethodDefinition } from '../../types'
import type { JsonRpcErrorPayload } from '../../core/errors'
import { executeRpcMethod } from '../rpc-hooks'
import { isRpcParameterDocs } from '../rpc-schema'
import { validateRpcParams, validateRpcResult } from '../rpc-validate'

/** JSON-RPC ID. */
export type JsonRpcId = string | number | null

/** JSON-RPC ошибка (совпадает по форме с `JsonRpcErrorPayload`). */
export type JsonRpcError = JsonRpcErrorPayload

/** JSON-RPC ответ. */
export interface JsonRpcResponse {
    jsonrpc: '2.0'
    result?: unknown
    error?: JsonRpcError
    id: JsonRpcId
}

/** Коды ошибок JSON-RPC 2.0. */
export const ERROR_CODES = {
    PARSE_ERROR: -32700,
    INVALID_REQUEST: -32600,
    METHOD_NOT_FOUND: -32601,
    INVALID_PARAMS: -32602,
    INTERNAL_ERROR: -32603,
    UNAUTHORIZED: -32001,
} as const

/** Результат подготовки параметров. */
type PreparedParams = { ok: true; params: unknown } | { ok: false; issues: unknown; message?: string }

/**
 * Проверяет, что params содержат live-сущность или wire/`_type`-маркер.
 *
 * Схема валидирует plain-проекцию, а handler должен получить live-значение;
 * для обычных plain-params сохраняем трансформации схемы.
 *
 * @param value params.
 * @returns `true`, если нужен `reviveValue`.
 */
function containsEntityValue(value: unknown): boolean {
    if (value === null || typeof value !== 'object') return false

    if (isRecord(value) || isRecordSet(value) || isDataSet(value)) return true
    if (isQuery(value) || isService(value) || isMemory(value)) return true

    // Бренд-guards сужают `value` до `never` — дальше работаем с `unknown`.
    const rest: unknown = value

    if (isObjectValue(rest) && typeof rest._type === 'string') {
        if (rest._type === 'function' || rest._type === 'dataset') return true
        if (getWireType(rest._type)) return true
    }

    if (Array.isArray(rest)) return rest.some(containsEntityValue)

    if (rest instanceof Map) {
        for (const [key, item] of rest) {
            if (containsEntityValue(key) || containsEntityValue(item)) return true
        }
        return false
    }

    if (rest instanceof Set) {
        for (const item of rest) {
            if (containsEntityValue(item)) return true
        }
        return false
    }

    if (isObjectValue(rest)) {
        for (const item of Object.values(rest)) {
            if (containsEntityValue(item)) return true
        }
    }

    return false
}

/**
 * Валидирует и оживляет параметры метода.
 *
 * Поддерживает новый docs-формат и legacy Standard Schema. Смешивать их
 * нельзя: `params` — либо массив, либо схема.
 *
 * @param target зарегистрированный метод.
 * @param raw сырые/живые параметры.
 * @returns параметры для handler'а или issues.
 */
async function prepareParams(target: RpcRegisteredMethod, raw: unknown): Promise<PreparedParams> {
    const spec = target.method.params

    if (spec === undefined) {
        try {
            return { ok: true, params: reviveValue(raw) }
        } catch (err) {
            return { ok: false, issues: (err as Error).message }
        }
    }

    if (isRpcParameterDocs(spec)) {
        const { value, issues } = validateRpcParams(spec, raw, target.namedTypes)
        if (issues.length > 0) return { ok: false, issues }
        return { ok: true, params: value }
    }

    try {
        // Стандартная схема (zod/valibot/arktype) не умеет в getters и
        // прототипы: валидируем plain-проекцию записи/коллекции.
        const plainParams = toPlainValue(raw)
        const result = await spec['~standard'].validate(plainParams)
        if ('issues' in result && result.issues) {
            return { ok: false, issues: result.issues }
        }
        // Для wire/live-params handler получает живое значение, а не
        // трансформированный схемой plain: иначе класс потеряется.
        return {
            ok: true,
            params: containsEntityValue(raw) ? reviveValue(raw) : (result as { value: unknown }).value,
        }
    } catch (err) {
        return { ok: false, issues: (err as Error).message }
    }
}

/**
 * Обрабатывает один JSON-RPC запрос.
 *
 * @param raw тело запроса (неизвестной формы).
 * @param fallbackId `id` по умолчанию.
 * @param registry реестр.
 * @param requestId ID запроса.
 * @param extension расширение контекста.
 * @returns JSON-RPC ответ.
 */
export async function processOne(
    raw: unknown,
    fallbackId: number,
    registry: RpcRegistry,
    requestId: string,
    extension: Record<string, unknown>,
): Promise<JsonRpcResponse> {
    let id: JsonRpcId = fallbackId
    if (raw && typeof raw === 'object' && 'id' in raw) {
        const rawId = (raw as { id: unknown }).id
        if (typeof rawId === 'string' || typeof rawId === 'number') id = rawId
        else if (rawId === null) id = null
    }

    if (!raw || typeof raw !== 'object') {
        return errorResponse(id, ERROR_CODES.INVALID_REQUEST, 'Invalid Request')
    }
    const reqObj = raw as Record<string, unknown>
    if (reqObj.jsonrpc !== '2.0') {
        return errorResponse(id, ERROR_CODES.INVALID_REQUEST, 'jsonrpc must be "2.0"')
    }
    if (typeof reqObj.method !== 'string') {
        return errorResponse(id, ERROR_CODES.INVALID_REQUEST, 'method must be a string')
    }

    const method = registry.getMethod(reqObj.method)
    if (!method || method.isService) {
        return errorResponse(id, ERROR_CODES.METHOD_NOT_FOUND, `Method "${reqObj.method}" not found`)
    }

    const authFail = checkAuth(method.method, extension)
    if (authFail) {
        return errorResponse(id, ERROR_CODES.UNAUTHORIZED, authFail)
    }

    // Сначала создаём контейнер, потом наполняем.
    // `call` рекурсивно ссылается на ctx — обходим TS2448.
    const ctx = {} as RpcContext

    ctx.requestId = requestId
    // Прикладной `System.Describe` (или другой метод) может отдать описание
    // реестра, не получая сам registry из framework'а.
    ctx.describe = () => registry.describe()
    ctx.call = async <R = unknown>(m: string, p?: unknown): Promise<R> => {
        const target = registry.getMethod(m)
        if (!target) {
            throw new TustenError(`Method "${m}" not found`)
        }
        const prepared = await prepareParams(target, p)
        if (!prepared.ok) {
            throw new TustenError(`Invalid params for "${m}": ${JSON.stringify(prepared.issues)}`)
        }
        // `ctx.call` использует тот же hook-runner, что и внешний вызов.
        return (await executeRpcMethod(target.fullName, target.method, prepared.params, ctx)) as R
    }

    // Мержим extension (user, db, trace...) до валидации/хуков: хуки уже
    // должны видеть `ctx.user`/`ctx.db`.
    for (const [k, v] of Object.entries(extension)) {
        ;(ctx as Record<string, unknown>)[k] = v
    }

    const prepared = await prepareParams(method, reqObj.params)
    if (!prepared.ok) {
        return errorResponse(id, ERROR_CODES.INVALID_PARAMS, 'Invalid params', prepared.issues, prepared.message)
    }

    try {
        const result = await executeRpcMethod(method.fullName, method.method, prepared.params, ctx)

        // В dev проверяем контракт результата; в prod не проходим по большим
        // коллекциям. Ошибка контракта не ломает ответ клиенту.
        if (process.env.NODE_ENV !== 'production' && method.method.result) {
            const issues = validateRpcResult(method.method.result, result, method.namedTypes)
            if (issues.length > 0) {
                console.warn(`[tusten] RPC contract mismatch: ${method.fullName}`, issues)
            }
        }

        // Live Record/RecordSet/Query/... → wire/маркеры; иначе JSON.stringify
        // потерял бы поля и классы.
        return { jsonrpc: '2.0', result: serializeValue(result, `$result.${reqObj.method}`), id }
    } catch (err) {
        console.error(`[tusten] RPC ${reqObj.method} error:`, err)
        const e = err as { message?: string; detail?: string }
        return errorResponse(id, ERROR_CODES.INTERNAL_ERROR, 'Internal error', e.message, e.detail)
    }
}

/**
 * Обрабатывает batch или одиночный запрос.
 *
 * @param body тело (`unknown`).
 * @param registry реестр.
 * @param requestId ID запроса.
 * @param extension расширение.
 * @returns одиночный ответ или массив.
 */
export async function processBody(
    body: unknown,
    registry: RpcRegistry,
    requestId: string,
    extension: Record<string, unknown>,
): Promise<JsonRpcResponse | JsonRpcResponse[]> {
    const isBatch = Array.isArray(body)
    const rawRequests: unknown[] = isBatch ? body : [body]

    if (isBatch && rawRequests.length === 0) {
        return {
            jsonrpc: '2.0',
            error: { code: ERROR_CODES.INVALID_REQUEST, message: 'Empty batch' },
            id: null,
        }
    }

    const responses: JsonRpcResponse[] = []
    for (let i = 0; i < rawRequests.length; i++) {
        responses.push(await processOne(rawRequests[i], i + 1, registry, requestId, extension))
    }
    return isBatch ? responses : responses[0]
}

/**
 * Проверяет auth.
 *
 * @param method определение метода.
 * @param extension контекст.
 * @returns сообщение об ошибке или `null`.
 */
function checkAuth(method: RpcMethodDefinition<unknown, unknown>, extension: Record<string, unknown>): string | null {
    if (!method.auth) return null
    const user = extension.user
    if (!user) return 'Unauthorized: user required'
    if (typeof method.auth === 'object' && 'roles' in method.auth) {
        const requiredRoles = method.auth.roles
        const userRoles = (user as { roles?: string[] }).roles ?? []
        const hasRole = requiredRoles.some((r) => userRoles.includes(r))
        if (!hasRole) {
            return `Unauthorized: required role ${requiredRoles.join(' | ')}`
        }
    }
    return null
}

/**
 * JSON-RPC ответ с ошибкой.
 *
 * @param id id.
 * @param code код.
 * @param message сообщение.
 * @param data дополнительные данные.
 * @param detail дополнительное описание.
 * @returns ответ.
 */
function errorResponse(id: JsonRpcId, code: number, message: string, data?: unknown, detail?: string): JsonRpcResponse {
    const error: JsonRpcError = { code, message }
    if (detail !== undefined) error.detail = detail
    if (data !== undefined) {
        // error.data тоже может содержать wire/live-сущности (issues,
        // контекст упавшего handler'а) — приводим к JSON-safe виду.
        try {
            error.data = serializeValue(data, '$error.data')
        } catch {
            error.data = data
        }
    }
    return { jsonrpc: '2.0', error, id }
}
