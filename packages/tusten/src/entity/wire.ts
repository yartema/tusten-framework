/**
 * Канонический wire-формат данных tusten.
 *
 * Wire — это JSON-safe представление `Record`/`RecordSet`: именно оно едет в
 * `__ROOT_STATE_STR__` и в JSON-RPC. Live-объекты (`Record`/`RecordSet`)
 * хранят wire внутри и отдают его за O(1) через `toJSON()`.
 *
 * @module entity/wire
 */

/** Универсальная запись-объект (plain-данные). */
export type AnyRecord = { [key: string]: unknown }

/**
 * Состояние записи.
 *
 * - `clean` — изменений нет;
 * - `changed` — поля изменены;
 * - `new` — запись ещё не сохранялась;
 * - `deleted` — запись помечена удалённой.
 */
export type RecordState = 'clean' | 'changed' | 'new' | 'deleted'

/** Метаданные ответа источника (пагинация и произвольные поля). */
export interface ResponseMeta {
    /** Общее количество записей на сервере. */
    total?: number
    /** Есть ли ещё данные за пределами загруженной страницы. */
    more?: boolean
    /** Произвольные метаданные источника. */
    [key: string]: unknown
}

/**
 * Схема wire-поля.
 *
 * `t` — wire-тип (`Строка`, `Число целое`, `Дата`, ...). Он не обязан
 * совпадать с `FieldType`: alias'ы (`varchar`, `datetime`, ...) сохраняются
 * в wire как есть.
 */
export interface FieldSchema {
    /** Имя поля. */
    n: string
    /** Wire-тип поля. */
    t: string
    /** Поле только для чтения (значение нельзя менять через `set`). */
    readonly?: boolean
}

/**
 * Wire-представление записи.
 *
 * Инвариант: `d[i]` соответствует `s[i].n`.
 */
export interface WireRecord {
    /** Маркер типа. */
    _type: 'record'
    /** `entityName` класса записи (для `fromWire`). */
    _entity?: string
    /** Значения полей (сериализованы через `Field`). */
    d: unknown[]
    /** Схема полей. */
    s: FieldSchema[]
    /** Есть ли несохранённые изменения (`0`/`1`). */
    f?: 0 | 1
    /** Запись ещё не сохранялась. */
    n?: boolean
    /** Запись помечена удалённой. */
    del?: boolean
    /** Instance-state (`Record._properties`), не wire-поля. */
    i?: AnyRecord
}

/**
 * Wire-представление коллекции записей.
 *
 * Инвариант: `d[row][field]` соответствует `s[field].n`.
 */
export interface WireRecordSet {
    /** Маркер типа. */
    _type: 'recordset'
    /** `entityName` класса записей коллекции. */
    _record?: string
    /** Строки значений (сериализованы через общую схему `s`). */
    d: unknown[][]
    /** Схема полей. */
    s: FieldSchema[]
    /** Метаданные ответа. */
    meta?: ResponseMeta
    /** Instance-state записей по индексу строки. */
    i?: { [index: string]: AnyRecord }
}

/**
 * Проверяет, что значение — объект (не `null` и не массив).
 *
 * @param value проверяемое значение.
 * @returns `true` для обычного объекта.
 */
export function isObjectValue(value: unknown): value is { [key: string]: unknown } {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Проверяет форму wire-записи.
 *
 * @param value проверяемое значение.
 * @returns `true`, если это wire-запись.
 */
export function isWireRecord(value: unknown): value is WireRecord {
    return isObjectValue(value) && value._type === 'record' && Array.isArray(value.d) && Array.isArray(value.s)
}

/**
 * Проверяет форму wire-набора.
 *
 * @param value проверяемое значение.
 * @returns `true`, если это wire-набор.
 */
export function isWireRecordSet(value: unknown): value is WireRecordSet {
    return isObjectValue(value) && value._type === 'recordset' && Array.isArray(value.d) && Array.isArray(value.s)
}
