/**
 * Guards для live-сущностей.
 *
 * Проверяют бренд (`Symbol.for`), а не `instanceof`: класс может быть
 * загружен из другого чанка SSR-сборки.
 *
 * @module entity/guards
 */

import {
    hasBrand,
    DATA_SET_BRAND,
    MEMORY_BRAND,
    QUERY_BRAND,
    RECORD_BRAND,
    RECORD_SET_BRAND,
    SERVICE_BRAND,
    SLICE_BRAND,
} from './brand'
import type { DataSet } from './data-set'
import type { Query } from './query'
import type { Record } from './record'
import type { RecordSet } from './record-set'
import type { AnyRecord } from './wire'

/**
 * Live-запись (`Record`).
 *
 * @param value проверяемое значение.
 * @returns `true` для live-записи.
 */
export function isRecord(value: unknown): value is Record<AnyRecord> {
    return hasBrand(value, RECORD_BRAND)
}

/**
 * Live-коллекция (`RecordSet`).
 *
 * @param value проверяемое значение.
 * @returns `true` для live-коллекции.
 */
export function isRecordSet(value: unknown): value is RecordSet<AnyRecord> {
    return hasBrand(value, RECORD_SET_BRAND)
}

/**
 * Транспортный контейнер (`DataSet`).
 *
 * @param value проверяемое значение.
 * @returns `true` для live-`DataSet`.
 */
export function isDataSet(value: unknown): value is DataSet<AnyRecord> {
    return hasBrand(value, DATA_SET_BRAND)
}

/**
 * Запрос (`Query`).
 *
 * @param value проверяемое значение.
 * @returns `true` для live-`Query`.
 */
export function isQuery(value: unknown): value is Query {
    return hasBrand(value, QUERY_BRAND)
}

/**
 * Источник RPC (`Service`).
 *
 * @param value проверяемое значение.
 * @returns `true` для live-`Service`.
 */
export function isService(value: unknown): value is object {
    return hasBrand(value, SERVICE_BRAND)
}

/**
 * Локальный источник (`Memory`).
 *
 * @param value проверяемое значение.
 * @returns `true` для live-`Memory`.
 */
export function isMemory(value: unknown): value is object {
    return hasBrand(value, MEMORY_BRAND)
}

/**
 * Слайс.
 *
 * @param value проверяемое значение.
 * @returns `true` для live-слайса.
 */
export function isSlice(value: unknown): value is object {
    return hasBrand(value, SLICE_BRAND)
}
