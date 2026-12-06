/**
 * Базовая схема wire-поля.
 *
 * `Field` знает, как значение живёт в приложении (plain) и как оно едет по
 * wire (JSON). Он же хранит wire-тип, поэтому схема из внешнего источника
 * переживает roundtrip без потерь.
 *
 * @module entity/field/field
 */

import type { FieldSchema } from '../wire'

/** Логический тип поля (не зависит от wire-имени). */
export enum FieldType {
    string = 'string',
    integer = 'integer',
    real = 'real',
    boolean = 'boolean',
    date = 'date',
    uuid = 'uuid',
    object = 'object',
    array = 'array',
}

/**
 * Конструктор поля.
 *
 * Используется в `TYPE_CONSTRUCTORS`: по wire-типу выбирается класс.
 */
export interface FieldConstructor {
    /** Создаёт поле по схеме. */
    new (schema: FieldSchema): Field
}

/**
 * Абстрактное поле записи.
 *
 * Наследники задают `getType()`/`getDefaultValue()` и преобразование
 * значений. Имя и wire-тип (`FieldSchema.t`) хранятся в базовом классе.
 */
export abstract class Field {
    /** Имя поля. */
    protected readonly _name: string

    /** Wire-тип из схемы (сохраняется как есть, включая alias'ы). */
    protected readonly _wireType: string

    /** Флаг «только чтение». */
    protected readonly _readonly: boolean

    /**
     * @param schema схема поля (`n`, `t`, опционально `readonly`).
     */
    constructor(schema: FieldSchema) {
        this._name = schema.n
        this._wireType = schema.t
        this._readonly = schema.readonly === true
    }

    /**
     * Имя поля.
     *
     * @returns имя из схемы.
     */
    getName(): string {
        return this._name
    }

    /**
     * Логический тип поля.
     *
     * @returns тип `FieldType`.
     */
    abstract getType(): FieldType

    /**
     * Wire-тип поля.
     *
     * @returns строка из `FieldSchema.t`.
     */
    getWireType(): string {
        return this._wireType
    }

    /**
     * Значение по умолчанию для отсутствующего поля.
     *
     * @returns default для типа.
     */
    abstract getDefaultValue(): unknown

    /**
     * Plain/runtime → wire.
     *
     * @param value значение приложения.
     * @returns JSON-safe значение.
     */
    abstract serialize(value: unknown): unknown

    /**
     * Wire → plain/runtime.
     *
     * @param value значение из wire.
     * @returns значение приложения.
     */
    abstract deserialize(value: unknown): unknown

    /**
     * Схема поля для wire.
     *
     * @returns `FieldSchema` с сохранённым wire-типом.
     */
    toSchema(): FieldSchema {
        const schema: FieldSchema = { n: this._name, t: this._wireType }
        if (this._readonly) schema.readonly = true
        return schema
    }

    /**
     * Поле доступно только для чтения.
     *
     * @returns `true`, если `set` должен игнорироваться.
     */
    isReadonly(): boolean {
        return this._readonly
    }
}
