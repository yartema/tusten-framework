/**
 * Реестр именованных функций.
 *
 * Функция не переносится через JSON/devalue сама по себе: замыкание нельзя
 * восстановить на другой стороне. Поэтому в state и JSON-RPC попадает только
 * ссылка `{ _type: 'function', name }`, а принимающая сторона достаёт функцию
 * из этого реестра.
 *
 * @module entity/functions
 */

import { TustenError } from '../core/errors'

/**
 * Любая функция.
 *
 * `(...args: never[])` принимает любую функцию по правилам вариантности
 * параметров и не требует `Function` (запрещён линтером).
 */
export type AnyFunction = (...args: never[]) => unknown

/** Реестр: имя → функция. */
const functionRegistry: Map<string, AnyFunction> = new Map()

/**
 * Регистрирует функцию под именем.
 *
 * @param name уникальное имя (`User/formatMoney`).
 * @param fn функция.
 * @throws {TustenError} если имя пустое.
 */
export function registerFunction(name: string, fn: AnyFunction): void {
    if (!name) throw new TustenError('registerFunction: пустое имя функции')

    const existing = functionRegistry.get(name)
    if (existing && existing !== fn && process.env.NODE_ENV !== 'production') {
        console.warn(`[tusten] registerFunction: функция "${name}" перезаписана`)
    }

    functionRegistry.set(name, fn)
}

/**
 * Регистрирует функцию и возвращает её (для цепочек).
 *
 * @param name уникальное имя (`User/formatMoney`).
 * @param fn функция.
 * @returns та же функция.
 * @throws {TustenError} если имя пустое.
 *
 * @example
 * ```ts
 * export const formatMoney = defineFunction('User/formatMoney', (value: number) => `${value} ₽`)
 * ```
 */
export function defineFunction<F extends AnyFunction>(name: string, fn: F): F {
    registerFunction(name, fn)
    return fn
}

/**
 * Достаёт функцию из реестра.
 *
 * @param name имя функции.
 * @returns функция или `undefined`.
 */
export function getFunction(name: string): AnyFunction | undefined {
    return functionRegistry.get(name)
}

/**
 * Ищет имя, под которым зарегистрирована функция.
 *
 * @param fn функция.
 * @returns имя или `undefined`, если функция не зарегистрирована.
 */
export function getFunctionName(fn: AnyFunction): string | undefined {
    for (const [name, registered] of functionRegistry) {
        if (registered === fn) return name
    }
    return undefined
}

/**
 * Очищает реестр (для тестов).
 */
export function clearFunctionRegistry(): void {
    functionRegistry.clear()
}
