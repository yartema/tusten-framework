/**
 * Бренды live-сущностей.
 *
 * `instanceof` ломается, если SSR-сборка разложила класс по разным чанкам
 * (два разных конструктора для одного класса). Поэтому live-сущности несут
 * `Symbol.for(...)`, а guards проверяют его — символ один на процесс.
 *
 * @module entity/brand
 */

/** Символ-бренд `Record`. */
export const RECORD_BRAND: symbol = Symbol.for('tusten/Record')

/** Символ-бренд `RecordSet`. */
export const RECORD_SET_BRAND: symbol = Symbol.for('tusten/RecordSet')

/** Символ-бренд `DataSet`. */
export const DATA_SET_BRAND: symbol = Symbol.for('tusten/DataSet')

/** Символ-бренд `Query`. */
export const QUERY_BRAND: symbol = Symbol.for('tusten/Query')

/** Символ-бренд `Service`. */
export const SERVICE_BRAND: symbol = Symbol.for('tusten/Service')

/** Символ-бренд `Memory`. */
export const MEMORY_BRAND: symbol = Symbol.for('tusten/Memory')

/** Символ-бренд слайса. */
export const SLICE_BRAND: symbol = Symbol.for('tusten/Slice')

/**
 * Ставит бренд на объект/прототип.
 *
 * Свойство не enumerable: бренд не попадает в `Object.keys`, JSON и
 * devalue-сериализацию.
 *
 * @param target прототип класса или экземпляр.
 * @param brand символ из этого модуля.
 */
export function markBrand(target: object, brand: symbol): void {
    if ((target as { [key: symbol]: unknown })[brand] === true) return
    Object.defineProperty(target, brand, {
        value: true,
        enumerable: false,
        configurable: true,
        writable: false,
    })
}

/**
 * Проверяет наличие бренда.
 *
 * @param value проверяемое значение.
 * @param brand символ из этого модуля.
 * @returns `true`, если бренд установлен (в том числе через прототип).
 */
export function hasBrand(value: unknown, brand: symbol): boolean {
    if (typeof value !== 'object' && typeof value !== 'function') return false
    if (value === null) return false
    return (value as { [key: symbol]: unknown })[brand] === true
}
