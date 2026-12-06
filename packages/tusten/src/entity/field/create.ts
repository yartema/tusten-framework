/**
 * Фабрики полей и таблица соответствия wire-типов.
 *
 * `TYPE_CONSTRUCTORS` — точка расширения: прикладной код может
 * зарегистрировать свой wire-тип и получить собственный `Field`.
 *
 * @module entity/field/create
 */

import { TustenError } from '../../core/errors'
import type { FieldSchema } from '../wire'
import { Field, FieldType, type FieldConstructor } from './field'
import {
    ArrayField,
    BooleanField,
    DateField,
    IntegerField,
    ObjectField,
    RealField,
    StringField,
    UuidField,
} from './fields'

/** Канонические wire-типы для каждого `FieldType`. */
export const DEFAULT_WIRE_TYPES: { [key in FieldType]: string } = {
    [FieldType.string]: 'Строка',
    [FieldType.integer]: 'Число целое',
    [FieldType.real]: 'Число дробное',
    [FieldType.boolean]: 'Логическое',
    [FieldType.date]: 'Дата',
    [FieldType.uuid]: 'UUID',
    [FieldType.object]: 'Объект',
    [FieldType.array]: 'Массив',
}

/**
 * Соответствие wire-типа и класса поля.
 *
 * Ключи нормализованы (`trim().toLowerCase()`). Пользовательские типы
 * добавляются через `registerFieldType`.
 */
export const TYPE_CONSTRUCTORS: { [wireType: string]: FieldConstructor } = {
    [FieldType.string]: StringField,
    [FieldType.integer]: IntegerField,
    [FieldType.real]: RealField,
    [FieldType.boolean]: BooleanField,
    [FieldType.date]: DateField,
    [FieldType.uuid]: UuidField,
    [FieldType.object]: ObjectField,
    [FieldType.array]: ArrayField,
}

/**
 * Alias'ы wire-типов (СБИС/JSON/ORM) → `FieldType`.
 *
 * У `identity`/`link`/`enum` строковое представление, у `record`/`model` —
 * объект, у `recordset` — массив.
 */
const WIRE_TYPE_ALIASES: { [wireType: string]: FieldType } = {
    ['строка']: FieldType.string,
    string: FieldType.string,
    str: FieldType.string,
    varchar: FieldType.string,
    text: FieldType.string,
    identity: FieldType.string,
    link: FieldType.string,
    enum: FieldType.string,

    ['число целое']: FieldType.integer,
    integer: FieldType.integer,
    int: FieldType.integer,
    long: FieldType.integer,

    ['число дробное']: FieldType.real,
    real: FieldType.real,
    float: FieldType.real,
    double: FieldType.real,
    decimal: FieldType.real,
    number: FieldType.real,
    money: FieldType.real,

    ['логическое']: FieldType.boolean,
    boolean: FieldType.boolean,
    bool: FieldType.boolean,

    ['дата']: FieldType.date,
    date: FieldType.date,
    datetime: FieldType.date,
    timestamp: FieldType.date,

    uuid: FieldType.uuid,

    ['объект']: FieldType.object,
    object: FieldType.object,
    json: FieldType.object,
    record: FieldType.object,
    model: FieldType.object,

    ['массив']: FieldType.array,
    array: FieldType.array,
    recordset: FieldType.array,
}

/**
 * Нормализует wire-тип.
 *
 * @param wireType wire-имя типа.
 * @returns ключ для таблиц соответствия.
 */
function normalizeWireType(wireType: string): string {
    return wireType.trim().toLowerCase()
}

/**
 * Приводит wire-тип к `FieldType`.
 *
 * @param wireType wire-имя типа.
 * @returns известный `FieldType` или `undefined`.
 */
export function resolveFieldType(wireType: string): FieldType | undefined {
    const key = normalizeWireType(wireType)
    if (key in TYPE_CONSTRUCTORS) {
        const type = key as FieldType
        return type in DEFAULT_WIRE_TYPES ? type : undefined
    }
    return WIRE_TYPE_ALIASES[key]
}

/**
 * Регистрирует пользовательский wire-тип.
 *
 * @param wireType wire-имя (например, `Money`).
 * @param ctor класс поля.
 */
export function registerFieldType(wireType: string, ctor: FieldConstructor): void {
    TYPE_CONSTRUCTORS[normalizeWireType(wireType)] = ctor
}

/**
 * Создаёт поле по схеме.
 *
 * Неизвестный wire-тип не ломает разбор внешних данных: используется
 * `StringField`, а исходное имя типа сохраняется в схеме.
 *
 * @param schema схема поля.
 * @returns экземпляр `Field`.
 * @throws {TustenError} если не задано имя поля.
 */
export function createField(schema: FieldSchema): Field {
    if (!schema || typeof schema.n !== 'string' || schema.n === '') {
        throw new TustenError('Field: не задано имя поля (schema.n)')
    }

    const wireType = schema.t || DEFAULT_WIRE_TYPES[FieldType.string]
    const key = normalizeWireType(wireType)
    const Ctor = TYPE_CONSTRUCTORS[key]
    if (Ctor) return new Ctor({ ...schema, t: wireType })

    const aliasType = WIRE_TYPE_ALIASES[key]
    const aliasedCtor = aliasType ? TYPE_CONSTRUCTORS[aliasType] : undefined
    return new (aliasedCtor ?? StringField)({ ...schema, t: wireType })
}

/**
 * Определяет `FieldType` по runtime-значению.
 *
 * @param value значение приложения.
 * @returns подходящий `FieldType`.
 */
export function inferFieldType(value: unknown): FieldType {
    if (value === null || value === undefined) return FieldType.string
    if (value instanceof Date) return FieldType.date
    if (Array.isArray(value)) return FieldType.array

    switch (typeof value) {
        case 'boolean':
            return FieldType.boolean
        case 'number':
            return Number.isInteger(value) ? FieldType.integer : FieldType.real
        case 'bigint':
            return FieldType.string
        case 'string':
            return FieldType.string
        case 'object':
            return FieldType.object
        default:
            return FieldType.string
    }
}

/**
 * Создаёт поле по имени и значению (auto-schema для `Record.set`).
 *
 * @param name имя поля.
 * @param value runtime-значение.
 * @param options дополнительные опции (`readonly`).
 * @param options.readonly пометить поле как readonly.
 * @returns экземпляр `Field`.
 */
export function createFieldForValue(name: string, value: unknown, options?: { readonly?: boolean }): Field {
    const type = inferFieldType(value)
    return createField({
        n: name,
        t: DEFAULT_WIRE_TYPES[type],
        ...(options?.readonly ? { readonly: true } : {}),
    })
}
