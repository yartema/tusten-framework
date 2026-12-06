import type { RpcAfterHook, RpcBeforeHook, RpcContext, RpcHookContext, RpcMethodDefinition } from '../types'

/** Нормализованные хуки одного метода. */
export interface RpcMethodHooks<P = unknown, R = unknown> {
    before: RpcBeforeHook<P>[]
    after: RpcAfterHook<P, R>[]
}

/**
 * Приводит одиночный хук/массив к массиву.
 *
 * @param hooks хук(и).
 * @returns массив.
 */
function toArray<T>(hooks: T | T[] | undefined): T[] {
    if (hooks === undefined) return []
    return Array.isArray(hooks) ? hooks : [hooks]
}

/**
 * Нормализует `before`/`after` в массивы.
 *
 * @param method определение метода.
 * @returns хуки.
 */
export function normalizeRpcHooks<P = unknown, R = unknown>(method: RpcMethodDefinition<P, R>): RpcMethodHooks<P, R> {
    return {
        before: toArray(method.before),
        after: toArray(method.after),
    }
}

/**
 * Выполняет метод с хуками.
 *
 * Порядок: `before` в порядке объявления → `handler` → `after` в обратном
 * порядке. `after` работает как `finally`: вызывается и после ошибки.
 * Ошибка `handler`/`before` имеет приоритет над ошибкой `after`.
 *
 * @param methodName каноническое полное имя.
 * @param method определение метода.
 * @param params live-параметры после валидации.
 * @param ctx контекст RPC.
 * @returns результат handler'а (возможно изменённый `after`).
 * @throws Ошибку `before`/`handler`/`after`.
 */
export async function executeRpcMethod<P = unknown, R = unknown>(
    methodName: string,
    method: RpcMethodDefinition<P, R>,
    params: P,
    ctx: RpcContext,
): Promise<R> {
    const hooks = normalizeRpcHooks(method)
    const startedAt = Date.now()
    const state: Record<string, unknown> = {}
    const hookCtx: RpcHookContext<P, R> = {
        method: methodName,
        params,
        ctx,
        state,
        startedAt,
    }

    let currentParams = params
    let result: R | undefined
    let error: unknown
    let failed = false

    for (const hook of hooks.before) {
        hookCtx.params = currentParams
        hookCtx.error = undefined
        try {
            await hook(hookCtx)
            currentParams = hookCtx.params
        } catch (err) {
            error = err
            failed = true
            break
        }
    }

    if (!failed) {
        try {
            result = await method.handler(currentParams, ctx)
        } catch (err) {
            error = err
            failed = true
        }
    }

    // `after` — finally по отношению к handler'у. Даже если упал `before`,
    // даём хукам шанс освободить ресурсы; ошибка before при этом сохраняется.
    const durationMs = Date.now() - startedAt
    for (const hook of [...hooks.after].reverse()) {
        hookCtx.durationMs = Date.now() - startedAt
        hookCtx.params = currentParams
        hookCtx.result = result
        hookCtx.error = error
        try {
            await hook(hookCtx)
            currentParams = hookCtx.params
            result = hookCtx.result
        } catch (afterError) {
            if (failed) {
                // Исходная ошибка важнее: ошибку хука только логируем.
                console.error(`[tusten] RPC ${methodName} after hook failed:`, afterError)
            } else {
                error = afterError
                failed = true
            }
        }
        hookCtx.durationMs = Math.max(durationMs, Date.now() - startedAt)
    }

    if (failed) throw error
    return result as R
}
