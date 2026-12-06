/**
 * Реализации `Field` для поддерживаемых типов.
 *
 * Все методы `serialize`/`deserialize` симметричны и безопасны к `null`:
 * отсутствующее значение остаётся `null`, а не превращается в `0`/`''`.
 *
 * @module entity/field/fields
 */

import { Field, FieldType } from './field'

/**
 * Нормализует значение к числу.
 *
 * @param value исходное значение.
 * @param integer нужно ли отбросить дробную часть.
 * @returns число или `null` для пустого/невалидного значения.
 */
function toNumber(value: unknown, integer: boolean): number | null {
    if (value === null || value === undefined) return null
    if (typeof value === 'bigint') return Number(value)
    if (typeof value === 'string' && value.trim() === '') return null

    const num = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(num)) return null
    return integer ? Math.trunc(num) : num
}

/**
 * Приводит значение к boolean.
 *
 * @param value исходное значение.
 * @returns boolean или `null` для пустого значения.
 */
function toBoolean(value: unknown): boolean | null {
    if (value === null || value === undefined) return null
    if (typeof value === 'boolean') return value
    if (typeof value === 'number') return value !== 0
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase()
        if (['', '0', 'false', 'no', 'нет'].includes(normalized)) return false
        return true
    }
    return Boolean(value)
}

/**
 * Приводит значение к `Date`.
 *
 * @param value `Date`, ISO-строка или timestamp.
 * @returns валидная дата или `null`.
 */
function toDate(value: unknown): Date | null {
    if (value === null || value === undefined) return null
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value

    const date = typeof value === 'number' ? new Date(value) : new Date(String(value))
    return Number.isNaN(date.getTime()) ? null : date
}

/** Строковое поле. */
export class StringField extends Field {
    /** @returns `FieldType.string`. */
    getType(): FieldType {
        return FieldType.string
    }

    /** @returns пустая строка. */
    getDefaultValue(): unknown {
        return ''
    }

    /**
     * @param value строковое значение.
     * @returns строка или `null`.
     */
    serialize(value: unknown): unknown {
        if (value === null || value === undefined) return null
        return typeof value === 'string' ? value : String(value)
    }

    /**
     * @param value значение из wire.
     * @returns строка или `null`.
     */
    deserialize(value: unknown): unknown {
        if (value === null || value === undefined) return null
        return typeof value === 'string' ? value : String(value)
    }
}

/** Целочисленное поле. */
export class IntegerField extends Field {
    /** @returns `FieldType.integer`. */
    getType(): FieldType {
        return FieldType.integer
    }

    /** @returns `0`. */
    getDefaultValue(): unknown {
        return 0
    }

    /**
     * @param value число/строка.
     * @returns целое число или `null`.
     */
    serialize(value: unknown): unknown {
        return toNumber(value, true)
    }

    /**
     * @param value значение из wire.
     * @returns целое число или `null`.
     */
    deserialize(value: unknown): unknown {
        return toNumber(value, true)
    }
}

/** Поле с плавающей точкой. */
export class RealField extends Field {
    /** @returns `FieldType.real`. */
    getType(): FieldType {
        return FieldType.real
    }

    /** @returns `0`. */
    getDefaultValue(): unknown {
        return 0
    }

    /**
     * @param value число/строка.
     * @returns число или `null`.
     */
    serialize(value: unknown): unknown {
        return toNumber(value, false)
    }

    /**
     * @param value значение из wire.
     * @returns число или `null`.
     */
    deserialize(value: unknown): unknown {
        return toNumber(value, false)
    }
}

/** Логическое поле. */
export class BooleanField extends Field {
    /** @returns `FieldType.boolean`. */
    getType(): FieldType {
        return FieldType.boolean
    }

    /** @returns `false`. */
    getDefaultValue(): unknown {
        return false
    }

    /**
     * @param value boolean/`0`/`1`/строка.
     * @returns boolean или `null`.
     */
    serialize(value: unknown): unknown {
        return toBoolean(value)
    }

    /**
     * @param value значение из wire.
     * @returns boolean или `null`.
     */
    deserialize(value: unknown): unknown {
        return toBoolean(value)
    }
}

/** Поле даты/времени. */
export class DateField extends Field {
    /** @returns `FieldType.date`. */
    getType(): FieldType {
        return FieldType.date
    }

    /** @returns `null`. */
    getDefaultValue(): unknown {
        return null
    }

    /**
     * @param value `Date`/ISO-строка/timestamp.
     * @returns ISO-строка или `null`.
     */
    serialize(value: unknown): unknown {
        const date = toDate(value)
        return date ? date.toISOString() : null
    }

    /**
     * @param value значение из wire.
     * @returns `Date` или `null`.
     */
    deserialize(value: unknown): unknown {
        return toDate(value)
    }
}

/** UUID-поле (строковое представление). */
export class UuidField extends StringField {
    /** @returns `FieldType.uuid`. */
    getType(): FieldType {
        return FieldType.uuid
    }
}

/** Поле-объект: значение едет в wire как есть (JSON-safe). */
export class ObjectField extends Field {
    /** @returns `FieldType.object`. */
    getType(): FieldType {
        return FieldType.object
    }

    /** @returns `null`. */
    getDefaultValue(): unknown {
        return null
    }

    /**
     * @param value plain-объект.
     * @returns значение без изменений.
     */
    serialize(value: unknown): unknown {
        return value === undefined ? null : value
    }

    /**
     * @param value значение из wire.
     * @returns значение без изменений.
     */
    deserialize(value: unknown): unknown {
        return value === undefined ? null : value
    }
}

/** Поле-массив: не-массив оборачивается в одноэлементный массив. */
export class ArrayField extends Field {
    /** @returns `FieldType.array`. */
    getType(): FieldType {
        return FieldType.array
    }

    /** @returns пустой массив. */
    getDefaultValue(): unknown {
        return []
    }

    /**
     * @param value массив или одиночное значение.
     * @returns массив или `null`.
     */
    serialize(value: unknown): unknown {
        if (value === null || value === undefined) return null
        return Array.isArray(value) ? value : [value]
    }

    /**
     * @param value значение из wire.
     * @returns массив или `null`.
     */
    deserialize(value: unknown): unknown {
        if (value === null || value === undefined) return null
        return Array.isArray(value) ? value : [value]
    }
}
