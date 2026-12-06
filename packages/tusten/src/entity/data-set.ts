/**
 * `DataSet` — транспортный контейнер ответа источника.
 *
 * Источник (`Service`/`Memory`) возвращает `DataSet`: в нём лежит либо wire
 * (`{ _type: 'recordset', d, s, meta }`), либо plain-ответ (`{ items }`,
 * `{ item }`, массив, объект). `DataSet` умеет единообразно достать из него
 * `RecordSet`/`Record`/скаляр, поэтому `_initState` пишет
 * `result.getAll()`/`result.getRow()` и не зависит от формы ответа.
 *
 * `DataSet` — транспорт: в `_state` слайса его класть нельзя (это проверяет
 * `assertLiveState` в этапе 6).
 *
 * @module entity/data-set
 */

import { TustenError } from '../core/errors'
import { markBrand, DATA_SET_BRAND } from './brand'
import { isRecord, isRecordSet } from './guards'
import { Record } from './record'
import type { RecordConstructor } from './record'
import { RecordSet } from './record-set'
import type { RecordSetConstructor } from './record-set'
import { isObjectValue, type AnyRecord, type ResponseMeta } from './wire'

/** Свойство с одной записью по умолчанию. */
const DEFAULT_ROW_PROPERTY = 'item'

/**
 * Конструктор записи, который принимает `DataSet`.
 *
 * Параметр `never` делает тип совместимым с любым `Record<T>`: `DataSet` не
 * создаёт запись сам (это делает `getAll`/`getRow`), ему нужен только
 * `entityName` и `getKeyProperty`.
 */
export interface DataSetRecordConstructor {
    /** Создаёт запись. */
    new (options?: never): { getKeyProperty(): string }
    /** Имя сущности для wire-поля `_entity`. */
    readonly entityName?: string
}

/**
 * Конструктор коллекции, который принимает `DataSet`.
 *
 * Достаточно, чтобы у результата был `getItems`; конкретный `RecordSet<T>`
 * подставляется в `getAll`.
 */
export interface DataSetListModule {
    /** Создаёт коллекцию. */
    new (options?: never): { getItems(): unknown[] }
}

/** Опции конструктора `DataSet`. */
export interface DataSetOptions {
    /** Ответ источника: wire или plain, как пришёл. */
    rawData?: unknown
    /** Явно указать, что `rawData` — wire (определяется и автоматически). */
    isWire?: boolean
    /** Свойство со списком (по умолчанию `items`). */
    itemsProperty?: string
    /** Свойство с метаданными (по умолчанию `meta`). */
    metaProperty?: string
    /** Класс записей. */
    record?: DataSetRecordConstructor
    /** Класс коллекции (если нужен кастомный `RecordSet`). */
    listModule?: DataSetListModule
    /** Ключевое поле. */
    keyProperty?: string
}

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
 * Транспортный контейнер ответа источника.
 *
 * @example
 * ```ts
 * const data = new DataSet({ rawData: { items: [{ id: 1 }], total: 1 } })
 * data.getAll().getItems() // [{ id: 1 }]
 * data.getRow()           // undefined: в ответе нет `item`
 * ```
 *
 * @template TRaw форма plain-ответа источника.
 */
export class DataSet<TRaw extends object = AnyRecord> {
    /** Ответ источника в исходном виде. */
    private _rawData: unknown

    /** `true`, если корень ответа — wire. */
    private _isWire: boolean

    /** Свойство со списком. */
    private _itemsProperty: string

    /** Свойство с метаданными. */
    private _metaProperty: string

    /** Класс записей. */
    private _record?: DataSetRecordConstructor

    /** Класс коллекции. */
    private _listModule?: DataSetListModule

    /** Ключевое поле. */
    private _keyProperty?: string

    /**
     * @param options исходный ответ и настройки разбора.
     */
    constructor(options: DataSetOptions = {}) {
        this._rawData = options.rawData
        this._itemsProperty = options.itemsProperty ?? 'items'
        this._metaProperty = options.metaProperty ?? 'meta'
        this._record = options.record
        this._listModule = options.listModule
        this._keyProperty = options.keyProperty

        // Wire определяем и автоматически: источник может не выставить флаг,
        // а `getAll`/`getRow` обязаны понять форму ответа.
        this._isWire = options.isWire === true || Record.isWire(this._rawData) || RecordSet.isWire(this._rawData)
    }

    /**
     * Ответ в исходном виде (wire или plain).
     *
     * @returns `rawData`, как пришёл из источника.
     */
    getRawData(): unknown {
        return this._rawData
    }

    /**
     * Нормализованный plain-ответ.
     *
     * Wire-записи и коллекции разворачиваются в plain-объекты/массивы,
     * вложенные plain-объекты обходятся рекурсивно.
     *
     * @returns plain-данные.
     */
    getPlain(): TRaw {
        return this._toPlain(this._rawData) as TRaw
    }

    /**
     * Корень ответа — wire.
     *
     * @returns `true`, если `rawData` — wire-запись/коллекция.
     */
    isWire(): boolean {
        return this._isWire
    }

    /**
     * Коллекция из ответа.
     *
     * Никогда не возвращает `undefined`: если данных нет — пустой `RecordSet`.
     *
     * @param property свойство со списком (по умолчанию `items`).
     * @returns live-коллекция.
     */
    getAll<T extends object = AnyRecord>(property?: string): RecordSet<T> {
        const raw = this._rawData

        if (isRecordSet(raw)) return raw as unknown as RecordSet<T>
        if (RecordSet.isWire(raw)) return this._makeSet<T>(raw)
        if (Array.isArray(raw)) return this._makeSet<T>(undefined, raw)

        const value = isObjectValue(raw) ? raw[property ?? this._itemsProperty] : undefined
        if (isRecordSet(value)) return value as unknown as RecordSet<T>
        if (RecordSet.isWire(value)) return this._makeSet<T>(value)
        if (Array.isArray(value)) return this._makeSet<T>(undefined, value, this.getMetaData())
        if (isPlainObject(value)) {
            const nested = value[this._itemsProperty]
            if (Array.isArray(nested)) return this._makeSet<T>(undefined, nested, this._metaFrom(value))
        }

        return this._makeSet<T>(undefined, undefined, this.getMetaData())
    }

    /**
     * Одна запись из ответа.
     *
     * Понимает wire-запись, wire-коллекцию (первая запись), массив (первый
     * элемент) и `raw.item`/`raw[property]`.
     *
     * @param property свойство с записью (по умолчанию `item`).
     * @returns live-запись или `undefined`.
     */
    getRow<T extends object = AnyRecord>(property?: string): Record<T> | undefined {
        const raw = this._rawData

        if (isRecord(raw)) return raw as unknown as Record<T>
        if (Record.isWire(raw)) return this._makeRecord<T>(raw)
        if (isRecordSet(raw)) return raw.at(0) as Record<T> | undefined
        if (RecordSet.isWire(raw)) return this._makeSet<T>(raw).at(0)
        if (Array.isArray(raw)) return this._rowFromValue<T>(raw[0])

        const value = isObjectValue(raw) ? raw[property ?? DEFAULT_ROW_PROPERTY] : undefined
        return this._rowFromValue<T>(value)
    }

    /**
     * Скалярное значение ответа.
     *
     * Для plain-ответа — `raw[property]`; для wire — поле `meta` (например,
     * `total`/`more`); иначе `undefined`.
     *
     * @param property имя свойства.
     * @returns значение или `undefined`.
     */
    getScalar<K extends keyof TRaw>(property: K): TRaw[K] {
        const raw = this._rawData

        if (this._isWire) {
            const meta = this._wireMeta(raw) as AnyRecord | undefined
            if (meta && Object.prototype.hasOwnProperty.call(meta, property)) return meta[property as string] as TRaw[K]
            return undefined as TRaw[K]
        }

        if (isRecordSet(raw)) {
            const meta = raw.getMetaData() as AnyRecord
            if (Object.prototype.hasOwnProperty.call(meta, property)) return meta[property as string] as TRaw[K]
            return undefined as TRaw[K]
        }

        if (typeof raw === 'object' && raw !== null) {
            return (raw as AnyRecord)[property as string] as TRaw[K]
        }
        return undefined as TRaw[K]
    }

    /**
     * Метаданные ответа.
     *
     * @returns `meta` или `{ total, more }` для plain-ответа без `meta`.
     */
    getMetaData(): ResponseMeta | undefined {
        const raw = this._rawData

        if (isRecordSet(raw)) return raw.getMetaData()
        if (RecordSet.isWire(raw)) return raw.meta
        if (isRecord(raw) || Record.isWire(raw)) return undefined

        if (isPlainObject(raw)) return this._metaFrom(raw)

        return undefined
    }

    /**
     * Свойство с метаданными.
     *
     * @returns имя свойства (по умолчанию `meta`).
     */
    getMetaProperty(): string {
        return this._metaProperty
    }

    /**
     * Ключевое поле.
     *
     * @returns имя ключа или `''`.
     */
    getKeyProperty(): string {
        if (this._keyProperty) return this._keyProperty

        // `_keyProperty` подкласса — instance-поле (class field), поэтому в
        // прототипе его обычно нет. Создаём пробную пустую запись, чтобы
        // получить значение по тому же правилу, что и `Record.getKeyProperty`.
        if (this._record) {
            try {
                const key = new (this._record as unknown as RecordConstructor)({}).getKeyProperty()
                if (key) {
                    this._keyProperty = key
                    return key
                }
            } catch {
                // Кастомный конструктор может требовать данных: ключ остаётся
                // неопределённым, `RecordSet` выведет его из схемы.
            }
        }

        return ''
    }

    /**
     * Класс записей.
     *
     * @returns конструктор (по умолчанию базовый `Record`).
     */
    getRecordType(): RecordConstructor {
        return (this._record ?? Record) as unknown as RecordConstructor
    }

    /**
     * Класс коллекции.
     *
     * @returns конструктор (по умолчанию базовый `RecordSet`).
     */
    getListModule(): RecordSetConstructor {
        return (this._listModule ?? RecordSet) as unknown as RecordSetConstructor
    }

    /**
     * Wire-представление ответа.
     *
     * @returns wire для wire/live, plain — как есть.
     */
    toWire(): unknown {
        return this.toJSON()
    }

    /**
     * Wire-представление ответа.
     *
     * @returns wire для wire/live, plain — как есть.
     */
    toJSON(): unknown {
        if (this._isWire) return this._rawData

        const raw = this._rawData
        if (isRecordSet(raw)) return raw.toJSON()
        if (isRecord(raw)) return raw.toJSON()
        return raw
    }

    /**
     * Создаёт live-коллекцию.
     *
     * @param wire wire-коллекция.
     * @param rawData plain-строки.
     * @param meta метаданные.
     * @returns live-коллекция.
     */
    private _makeSet<T extends object>(wire?: unknown, rawData?: unknown[], meta?: ResponseMeta): RecordSet<T> {
        const Ctor = this.getListModule() as unknown as RecordSetConstructor<T>
        const keyProperty = this.getKeyProperty() || undefined
        return new Ctor({
            wire: wire as never,
            rawData,
            record: this.getRecordType() as unknown as RecordConstructor<T>,
            keyProperty,
            meta,
        })
    }

    /**
     * Создаёт live-запись из wire/plain.
     *
     * @param value wire-запись или plain-объект.
     * @returns live-запись.
     * @throws {TustenError} если значение не похоже на запись.
     */
    private _makeRecord<T extends object>(value: unknown): Record<T> {
        const keyProperty = this.getKeyProperty() || undefined
        if (Record.isWire(value)) {
            return Record.fromWire<T>(value, {
                keyProperty,
                record: this.getRecordType() as unknown as RecordConstructor<T>,
            })
        }
        if (isPlainObject(value)) {
            const Ctor = this.getRecordType() as unknown as RecordConstructor<T>
            return new Ctor({ rawData: value as T, keyProperty })
        }
        throw new TustenError('DataSet: ожидалась wire-запись или plain-объект')
    }

    /**
     * Превращает значение из `getRow` в live-запись.
     *
     * @param value live/wire/plain/массив.
     * @returns live-запись или `undefined`.
     */
    private _rowFromValue<T extends object>(value: unknown): Record<T> | undefined {
        if (value === undefined || value === null) return undefined
        if (isRecord(value)) return value as unknown as Record<T>
        if (Record.isWire(value)) return this._makeRecord<T>(value)
        if (isRecordSet(value)) return value.at(0) as Record<T> | undefined
        if (RecordSet.isWire(value)) return this._makeSet<T>(value).at(0)
        if (Array.isArray(value)) return value.length > 0 ? this._rowFromValue<T>(value[0]) : undefined
        if (isPlainObject(value)) return this._makeRecord<T>(value)
        return undefined
    }

    /**
     * Достаёт meta из plain-контейнера.
     *
     * @param value plain-контейнер.
     * @returns метаданные или `undefined`.
     */
    private _metaFrom(value: AnyRecord): ResponseMeta | undefined {
        const result: ResponseMeta = {}
        // Некоторые источники кладут пагинацию в корень ответа, а не в meta;
        // `meta` при этом авторитетнее и перекрывает корневые значения.
        if (Object.prototype.hasOwnProperty.call(value, 'total')) result.total = value.total as number
        if (Object.prototype.hasOwnProperty.call(value, 'more')) result.more = value.more as boolean

        const meta = value[this._metaProperty]
        if (isPlainObject(meta)) Object.assign(result, meta)

        return Object.keys(result).length > 0 ? result : undefined
    }

    /**
     * Достаёт meta из wire-ответа.
     *
     * @param raw wire-ответ.
     * @returns метаданные или `undefined`.
     */
    private _wireMeta(raw: unknown): ResponseMeta | undefined {
        if (RecordSet.isWire(raw)) return raw.meta
        return undefined
    }

    /**
     * Рекурсивно материализует plain-представление.
     *
     * @param value произвольное значение ответа.
     * @returns plain-значение.
     */
    private _toPlain(value: unknown): unknown {
        if (isRecord(value)) return value.getRawData()
        if (isRecordSet(value)) return value.getItems()
        if (Record.isWire(value)) return this._makeRecord(value).getRawData()
        if (RecordSet.isWire(value)) return this._makeSet(value).getItems()
        if (Array.isArray(value)) return value.map((item) => this._toPlain(item))
        if (isPlainObject(value)) {
            const result: AnyRecord = {}
            for (const [key, nested] of Object.entries(value)) result[key] = this._toPlain(nested)
            return result
        }
        return value
    }
}

markBrand(DataSet.prototype, DATA_SET_BRAND)
