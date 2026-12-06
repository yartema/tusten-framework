/**
 * Кодек state/JSON-RPC: live-сущности ↔ wire/`_type`-маркеры.
 *
 * `serializeValue` превращает live-`Record`/`RecordSet`/`Query`/`Service`/
 * `Memory`/функции в JSON-safe представление, `reviveValue`/`restoreFromPlain`
 * собирают live обратно. `DataSet` — транспортный контейнер: в state и
 * params он не попадает (это ошибка с подсказкой).
 *
 * Один `WeakMap`-контекст на вызов сохраняет циклы и повторные ссылки.
 *
 * @module entity/codec
 */

import { TustenError } from '../core/errors'
import { getFunction, getFunctionName } from './functions'
import type { AnyFunction } from './functions'
import { isDataSet, isMemory, isQuery, isRecord, isRecordSet, isService } from './guards'
import { Record } from './record'
import { RecordSet } from './record-set'
import { getWireType } from './registry'
import { isObjectValue, type AnyRecord } from './wire'

/** Ошибка «DataSet в state/params». */
const DATA_SET_STATE_ERROR =
    'DataSet нельзя хранить в state/params; используйте getAll()/getRow() (live Record/RecordSet)'

/** Ошибка «сырой wire в state после _initState». */
const RAW_WIRE_STATE_ERROR = 'В state попали сырые wire-данные: верните live Record/RecordSet из _initState'

/** Режим проверки state. */
type LiveStateMode = 'hydrate' | 'hydrateFromState'

/**
 * Проверяет, что значение — plain-объект.
 *
 * @param value проверяемое значение.
 * @returns `true` для `{}` и `Object.create(null)`.
 */
function isPlainObject(value: unknown): value is AnyRecord {
    if (!isObjectValue(value)) return false
    const proto = Object.getPrototypeOf(value)
    return proto === Object.prototype || proto === null
}

/**
 * Проверяет live-сущность, которая умеет сериализоваться в `_type`-маркер.
 *
 * @param value проверяемое значение.
 * @returns `true` для `Record`/`RecordSet`/`Query`/`Service`/`Memory`.
 */
function isLiveEntity(value: unknown): boolean {
    return isRecord(value) || isRecordSet(value) || isQuery(value) || isService(value) || isMemory(value)
}

/**
 * Проверяет `_type`-маркер функции.
 *
 * @param value проверяемое значение.
 * @returns `true` для `{ _type: 'function', name }`.
 */
function isFunctionMarker(value: unknown): value is { _type: 'function'; name: string } {
    return isObjectValue(value) && value._type === 'function' && typeof value.name === 'string'
}

/**
 * Создаёт заглушку отсутствующей функции.
 *
 * @param name имя функции.
 * @returns функция, бросающая `TustenError` при вызове.
 */
function createMissingFunction(name: string): AnyFunction {
    const stub = (): never => {
        throw new TustenError(`Функция "${name}" не зарегистрирована; используйте defineFunction(name, fn)`)
    }
    Object.defineProperty(stub, 'name', { value: `missing:${name}`, configurable: true })
    return stub
}

/**
 * Восстанавливает функцию из `_type`-маркера.
 *
 * @param marker маркер `{ _type: 'function', name }`.
 * @param marker.name имя функции.
 * @returns зарегистрированная функция или dev-заглушка.
 */
function reviveFunction(marker: { name: string }): AnyFunction {
    const fn = getFunction(marker.name)
    if (fn) return fn

    if (process.env.NODE_ENV !== 'production') {
        console.warn(`[tusten] функция "${marker.name}" не зарегистрирована; возвращена заглушка`)
    }
    return createMissingFunction(marker.name)
}

/**
 * Сериализует функцию в `_type`-маркер.
 *
 * @param fn функция.
 * @param path путь для сообщения об ошибке.
 * @returns маркер `{ _type: 'function', name }`.
 * @throws {TustenError} если функция не зарегистрирована через `defineFunction`.
 */
function serializeFunction(fn: AnyFunction, path: string): unknown {
    const name = getFunctionName(fn)
    if (!name) {
        throw new TustenError(`Функция в "${path}" не зарегистрирована; используйте defineFunction(name, fn)`)
    }
    return { _type: 'function', name }
}

/**
 * Приводит live-сущность к wire/маркеру.
 *
 * `Record`/`RecordSet` отдают `toJSON()` за O(1), остальные — собственный
 * `_type`-маркер.
 *
 * @param value live-сущность.
 * @param path путь для ошибок.
 * @param seen контекст циклов.
 * @returns JSON-safe значение.
 */
function serializeEntity(value: object, path: string, seen: WeakMap<object, unknown>): unknown {
    const toJson = (value as { toJSON?: () => unknown }).toJSON
    if (typeof toJson !== 'function') return value

    const raw = toJson.call(value)
    const result = serializeInternal(raw, path, seen)
    seen.set(value, result)
    return result
}

/**
 * Рекурсивная часть `serializeValue`.
 *
 * @param value значение.
 * @param path путь для ошибок.
 * @param seen контекст циклов.
 * @returns JSON-safe значение.
 */
function serializeInternal(value: unknown, path: string, seen: WeakMap<object, unknown>): unknown {
    if (typeof value === 'function') return serializeFunction(value as AnyFunction, path)
    if (value === null || typeof value !== 'object') return value

    if (seen.has(value)) return seen.get(value)

    if (isLiveEntity(value)) return serializeEntity(value, path, seen)

    if (isDataSet(value)) throw new TustenError(DATA_SET_STATE_ERROR)

    if (value instanceof Date) return value

    if (Array.isArray(value)) {
        const result: unknown[] = []
        seen.set(value, result)
        value.forEach((item, index) => {
            result.push(serializeInternal(item, `${path}[${index}]`, seen))
        })
        return result
    }

    if (value instanceof Map) {
        const result = new Map<unknown, unknown>()
        seen.set(value, result)
        for (const [key, item] of value) {
            result.set(serializeInternal(key, `${path}<key>`, seen), serializeInternal(item, `${path}<value>`, seen))
        }
        return result
    }

    if (value instanceof Set) {
        const result = new Set<unknown>()
        seen.set(value, result)
        let index = 0
        for (const item of value) {
            result.add(serializeInternal(item, `${path}[${index}]`, seen))
            index += 1
        }
        return result
    }

    if (isPlainObject(value)) {
        const result: AnyRecord = {}
        seen.set(value, result)
        for (const [key, item] of Object.entries(value)) {
            result[key] = serializeInternal(item, `${path}.${key}`, seen)
        }
        return result
    }

    return value
}

/**
 * Сериализует значение в wire/`_type`-маркеры.
 *
 * - live `Record`/`RecordSet` → wire (`toJSON()`);
 * - live `Query`/`Service`/`Memory` → `_type`-маркер;
 * - функция → `{ _type: 'function', name }` (только `defineFunction`);
 * - `DataSet` → `TustenError`;
 * - массивы/plain/`Map`/`Set` — рекурсивно.
 *
 * @param value значение.
 * @param path путь для сообщений об ошибках.
 * @returns JSON-safe значение.
 * @throws {TustenError} для `DataSet` или незарегистрированной функции.
 */
export function serializeValue(value: unknown, path = '$'): unknown {
    return serializeInternal(value, path, new WeakMap())
}

/**
 * Рекурсивная часть `reviveValue`.
 *
 * @param value wire/маркер/plain.
 * @param seen контекст циклов.
 * @returns live/plain значение.
 */
function reviveInternal(value: unknown, seen: WeakMap<object, unknown>): unknown {
    if (value === null || typeof value !== 'object') return value
    if (isLiveEntity(value) || isDataSet(value)) return value

    if (seen.has(value)) return seen.get(value)

    if (Record.isWire(value)) {
        const record = Record.fromWire(value)
        seen.set(value, record)
        return record
    }

    if (RecordSet.isWire(value)) {
        const set = RecordSet.fromWire(value)
        seen.set(value, set)
        return set
    }

    if (isObjectValue(value) && typeof value._type === 'string') {
        if (value._type === 'dataset') throw new TustenError(DATA_SET_STATE_ERROR)
        if (isFunctionMarker(value)) return reviveFunction(value)

        const reviver = getWireType(value._type)
        if (reviver) {
            const revived = reviver(value)
            seen.set(value, revived)
            return revived
        }
    }

    if (Array.isArray(value)) {
        const result: unknown[] = []
        seen.set(value, result)
        for (const item of value) result.push(reviveInternal(item, seen))
        return result
    }

    if (value instanceof Map) {
        const result = new Map<unknown, unknown>()
        seen.set(value, result)
        for (const [key, item] of value) result.set(reviveInternal(key, seen), reviveInternal(item, seen))
        return result
    }

    if (value instanceof Set) {
        const result = new Set<unknown>()
        seen.set(value, result)
        for (const item of value) result.add(reviveInternal(item, seen))
        return result
    }

    if (isPlainObject(value)) {
        const result: AnyRecord = {}
        seen.set(value, result)
        for (const [key, item] of Object.entries(value)) result[key] = reviveInternal(item, seen)
        return result
    }

    return value
}

/**
 * Восстанавливает live-сущности из wire/`_type`-маркеров.
 *
 * @param value wire/маркер/plain.
 * @returns live/plain значение.
 * @throws {TustenError} если встретился маркер `DataSet`.
 * @template T ожидаемый тип результата.
 */
export function reviveValue<T = unknown>(value: unknown): T {
    return reviveInternal(value, new WeakMap()) as T
}

/**
 * Восстанавливает state слайса из plain-представления.
 *
 * Синоним `reviveValue` с акцентом на гидратацию: live-бренды проходят как
 * есть, wire превращается в live, маркеры — в сущности/функции.
 *
 * @param value plain/wire state.
 * @returns live state.
 * @throws {TustenError} если встретился маркер `DataSet`.
 * @template T ожидаемый тип результата.
 */
export function restoreFromPlain<T = unknown>(value: unknown): T {
    return reviveValue<T>(value)
}

/**
 * Рекурсивная часть `toPlainValue`.
 *
 * @param value live/wire/plain.
 * @param seen контекст циклов.
 * @returns plain-значение.
 */
function toPlainInternal(value: unknown, seen: WeakMap<object, unknown>): unknown {
    if (value === null || typeof value !== 'object') return value

    if (seen.has(value)) return seen.get(value)

    if (isRecord(value)) return value.getRawData()
    if (isRecordSet(value)) return value.getItems()
    if (isDataSet(value)) return value.getPlain()
    if (isQuery(value)) return value.toParams()
    if (isService(value) || isMemory(value)) {
        const toJson = (value as { toJSON?: () => unknown }).toJSON
        if (typeof toJson === 'function') {
            const marker = toJson.call(value)
            if (isObjectValue(marker) && isObjectValue(marker.options)) return marker.options
        }
        return value
    }

    // `isService`/`isMemory` типизированы как `value is object`; после их
    // исключения TS сужает `value` до `never`. Дальше работаем с `unknown`.
    const restValue: unknown = value

    if (Record.isWire(restValue)) return Record.fromWire(restValue).getRawData()
    if (RecordSet.isWire(restValue)) return RecordSet.fromWire(restValue).getItems()

    if (isObjectValue(restValue) && restValue._type === 'function') return restValue
    if (isObjectValue(restValue) && restValue._type === 'dataset') throw new TustenError(DATA_SET_STATE_ERROR)

    if (isObjectValue(restValue) && typeof restValue._type === 'string') {
        const reviver = getWireType(restValue._type)
        if (reviver) {
            const plain = toPlainInternal(reviver(restValue), seen)
            seen.set(restValue, plain)
            return plain
        }
    }

    if (Array.isArray(restValue)) {
        const result: unknown[] = []
        seen.set(restValue, result)
        for (const item of restValue) result.push(toPlainInternal(item, seen))
        return result
    }

    if (restValue instanceof Map) {
        const result = new Map<unknown, unknown>()
        seen.set(restValue, result)
        for (const [key, item] of restValue) result.set(toPlainInternal(key, seen), toPlainInternal(item, seen))
        return result
    }

    if (restValue instanceof Set) {
        const result = new Set<unknown>()
        seen.set(restValue, result)
        for (const item of restValue) result.add(toPlainInternal(item, seen))
        return result
    }

    if (isPlainObject(restValue)) {
        const result: AnyRecord = {}
        seen.set(restValue, result)
        for (const [key, item] of Object.entries(restValue)) result[key] = toPlainInternal(item, seen)
        return result
    }

    return restValue
}

/**
 * Plain-проекция значения для Standard Schema.
 *
 * Схема (zod/valibot/arktype) не умеет в геттеры/прототипы, поэтому видит
 * `getRawData()`/`getItems()`/`toParams()`, а handler получает live-значение.
 *
 * @param value live/wire/plain.
 * @returns plain-проекция.
 * @throws {TustenError} если встретился маркер `DataSet`.
 */
export function toPlainValue(value: unknown): unknown {
    return toPlainInternal(value, new WeakMap())
}

/**
 * Рекурсивная часть `assertLiveState`.
 *
 * @param value state.
 * @param mode режим проверки.
 * @param seen контекст циклов.
 */
function assertLiveStateInternal(value: unknown, mode: LiveStateMode, seen: WeakSet<object>): void {
    if (value === null || typeof value !== 'object') return
    if (isLiveEntity(value)) return
    if (seen.has(value)) return
    seen.add(value)

    if (isDataSet(value) || (isObjectValue(value) && value._type === 'dataset')) {
        throw new TustenError(
            'DataSet нельзя хранить в state слайса: верните result.getAll()/result.getRow() (live Record/RecordSet)',
        )
    }

    if (mode === 'hydrate' && (Record.isWire(value) || RecordSet.isWire(value))) {
        throw new TustenError(RAW_WIRE_STATE_ERROR)
    }

    if (Array.isArray(value)) {
        for (const item of value) assertLiveStateInternal(item, mode, seen)
        return
    }

    if (value instanceof Map) {
        for (const [key, item] of value) {
            assertLiveStateInternal(key, mode, seen)
            assertLiveStateInternal(item, mode, seen)
        }
        return
    }

    if (value instanceof Set) {
        for (const item of value) assertLiveStateInternal(item, mode, seen)
        return
    }

    if (isPlainObject(value)) {
        for (const item of Object.values(value)) assertLiveStateInternal(item, mode, seen)
    }
}

/**
 * Проверяет, что state слайса содержит live-значения, а не транспорт.
 *
 * - `DataSet` (live или маркер) — всегда ошибка;
 * - сырой wire после `_initState` — ошибка только в режиме `hydrate`
 *   (`hydrateFromState` уже восстановил wire через `restoreFromPlain`).
 *
 * @param value state слайса.
 * @param mode `hydrate` (сервер) или `hydrateFromState` (клиент).
 * @throws {TustenError} если в state попал `DataSet` или (для `hydrate`) wire.
 */
export function assertLiveState(value: unknown, mode: LiveStateMode = 'hydrate'): void {
    assertLiveStateInternal(value, mode, new WeakSet())
}
