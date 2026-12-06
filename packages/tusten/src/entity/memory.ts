/**
 * `Memory` — локальный источник данных без сервера.
 *
 * `Memory` хранит live-`RecordSet` и реализует тот же контракт `DataSource`,
 * что и `Service`: `query`/`read`/`create`/`update`/`move`/`destroy`
 * возвращают `DataSet` или live-записи. Поэтому `loadData` не зависит от
 * того, откуда пришли данные, а тесты и SSR-примеры работают без RPC.
 *
 * Источник живёт в state слайса: `toJSON()` отдаёт `_type: 'memory'`, а
 * `fromWire` восстанавливает данные и класс записи из реестра.
 *
 * @module entity/memory
 */

import { TustenError } from '../core/errors'
import { markBrand, MEMORY_BRAND } from './brand'
import type { DataSource, MoveMeta } from './data-source'
import { DataSet } from './data-set'
import { isRecord, isRecordSet } from './guards'
import { Query } from './query'
import { Record } from './record'
import type { RecordConstructor } from './record'
import { RecordSet } from './record-set'
import type { RecordSetConstructor } from './record-set'
import { getEntityType, registerWireType } from './registry'
import { isObjectValue, type AnyRecord, type WireRecordSet } from './wire'

/** Данные, из которых можно создать `Memory`. */
export type MemoryData<T extends object = AnyRecord> = unknown[] | RecordSet<T> | WireRecordSet

/** Опции конструктора `Memory`. */
export interface MemoryOptions<T extends object = AnyRecord> {
    /** Исходные данные: plain-массив, live-`RecordSet` или wire-набор. */
    data?: MemoryData<T>
    /** Ключевое поле. */
    keyProperty?: string
    /** Класс записей. */
    record?: RecordConstructor<T>
    /** Класс коллекции. */
    listModule?: RecordSetConstructor<T>
    /** Копировать исходные данные, чтобы не менять их снаружи (по умолчанию `true`). */
    clone?: boolean
}

/**
 * Опции `Memory` в wire-представлении.
 *
 * `record` — `entityName` класса: сам конструктор в JSON не помещается.
 */
export interface SerializedMemoryOptions {
    /** Данные источника (обычно wire-набор). */
    data?: unknown
    /** Ключевое поле. */
    keyProperty?: string
    /** `entityName` класса записи. */
    record?: string
    /** Копировать ли данные. */
    clone?: boolean
}

/** Wire-представление `Memory` для state и JSON-RPC. */
export interface SerializedMemory {
    /** Маркер типа. */
    _type: 'memory'
    /** Опции источника. */
    options: SerializedMemoryOptions
}

/**
 * Проверяет, что значение — wire-представление `Memory`.
 *
 * @param value проверяемое значение.
 * @returns `true` для `{ _type: 'memory', options }`.
 */
export function isWireMemory(value: unknown): value is SerializedMemory {
    return isObjectValue(value) && value._type === 'memory' && isObjectValue(value.options)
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
 * Клонирует значение данных.
 *
 * Нужен для `clone: true`: исходный массив/wire не должен меняться при
 * мутациях источника.
 *
 * @param value значение.
 * @param seen карта уже скопированных объектов (циклы/повторные ссылки).
 * @returns независимая копия.
 */
function cloneValue(value: unknown, seen: Map<object, unknown> = new Map()): unknown {
    if (typeof value !== 'object' || value === null) return value
    if (value instanceof Date) return new Date(value.getTime())
    if (seen.has(value)) return seen.get(value)

    if (Array.isArray(value)) {
        const copy: unknown[] = []
        seen.set(value, copy)
        for (const item of value) copy.push(cloneValue(item, seen))
        return copy
    }

    if (value instanceof Map) {
        const copy = new Map<unknown, unknown>()
        seen.set(value, copy)
        for (const [key, item] of value) copy.set(cloneValue(key, seen), cloneValue(item, seen))
        return copy
    }

    if (value instanceof Set) {
        const copy = new Set<unknown>()
        seen.set(value, copy)
        for (const item of value) copy.add(cloneValue(item, seen))
        return copy
    }

    if (isPlainObject(value)) {
        const copy: AnyRecord = {}
        seen.set(value, copy)
        for (const [key, item] of Object.entries(value)) copy[key] = cloneValue(item, seen)
        return copy
    }

    return value
}

/**
 * Сравнивает два значения данных.
 *
 * `Date` сравнивается по времени, массивы/plain-объекты — рекурсивно:
 * `Query.eq('date', new Date(...))` должен работать и на десериализованных
 * `Date`-полях.
 *
 * @param left первое значение.
 * @param right второе значение.
 * @returns `true`, если значения эквивалентны.
 */
function valuesEqual(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) return true
    if (left instanceof Date && right instanceof Date) return left.getTime() === right.getTime()
    if (Array.isArray(left) && Array.isArray(right)) {
        if (left.length !== right.length) return false
        for (let i = 0; i < left.length; i += 1) {
            if (!valuesEqual(left[i], right[i])) return false
        }
        return true
    }
    if (isObjectValue(left) && isObjectValue(right)) {
        const leftKeys = Object.keys(left)
        const rightKeys = Object.keys(right)
        if (leftKeys.length !== rightKeys.length) return false
        for (const key of leftKeys) {
            if (!Object.prototype.hasOwnProperty.call(right, key)) return false
            if (!valuesEqual(left[key], right[key])) return false
        }
        return true
    }
    return false
}

/**
 * Приводит значение к сравнимому виду.
 *
 * @param value значение поля.
 * @returns число, строка или `undefined` для `null`/`undefined`.
 */
function comparableValue(value: unknown): number | string | undefined {
    if (value === null || value === undefined) return undefined
    if (value instanceof Date) return value.getTime()
    if (typeof value === 'number' || typeof value === 'string') return value
    if (typeof value === 'boolean') return value ? 1 : 0
    return String(value)
}

/**
 * Сравнивает два значения для `orderBy`.
 *
 * @param left первое значение.
 * @param right второе значение.
 * @returns `< 0`, `0` или `> 0`.
 */
function compareValues(left: unknown, right: unknown): number {
    const a = comparableValue(left)
    const b = comparableValue(right)
    if (a === undefined || b === undefined) return 0
    if (typeof a === 'number' && typeof b === 'number') return a - b
    const leftText = String(a)
    const rightText = String(b)
    if (leftText < rightText) return -1
    if (leftText > rightText) return 1
    return 0
}

/**
 * Собирает `RegExp` из SQL-шаблона (`%` — любая строка, `_` — один символ).
 *
 * @param pattern шаблон `like`.
 * @returns регистронезависимое выражение.
 */
function likeToRegExp(pattern: string): RegExp {
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const source = escaped.replace(/%/g, '.*').replace(/_/g, '.')
    return new RegExp(`^${source}$`, 'i')
}

/**
 * Проверяет одно условие выборки.
 *
 * @param record live-запись.
 * @param field имя поля.
 * @param op оператор (`eq`/`ne`/`gt`/`gte`/`lt`/`lte`/`in`/`like`).
 * @param expected ожидаемое значение.
 * @returns `true`, если запись подходит.
 * @throws {TustenError} если оператор неизвестен.
 */
function matchesCondition(record: Record<AnyRecord>, field: string, op: string, expected: unknown): boolean {
    const actual = record.get(field as never)

    switch (op) {
        case 'eq':
            return valuesEqual(actual, expected)
        case 'ne':
            return !valuesEqual(actual, expected)
        case 'gt': {
            const a = comparableValue(actual)
            const b = comparableValue(expected)
            return a !== undefined && b !== undefined && compareValues(a, b) > 0
        }
        case 'gte': {
            const a = comparableValue(actual)
            const b = comparableValue(expected)
            return a !== undefined && b !== undefined && compareValues(a, b) >= 0
        }
        case 'lt': {
            const a = comparableValue(actual)
            const b = comparableValue(expected)
            return a !== undefined && b !== undefined && compareValues(a, b) < 0
        }
        case 'lte': {
            const a = comparableValue(actual)
            const b = comparableValue(expected)
            return a !== undefined && b !== undefined && compareValues(a, b) <= 0
        }
        case 'in':
            return Array.isArray(expected) && expected.some((item) => valuesEqual(actual, item))
        case 'like':
            return typeof expected === 'string' && typeof actual === 'string' && likeToRegExp(expected).test(actual)
        default:
            throw new TustenError(`Memory: неизвестный оператор фильтра "${op}"`)
    }
}

/**
 * Проверяет выражение фильтра.
 *
 * Поддерживает `undefined`, одно условие `{ field, op, value }`, массив
 * условий (AND), plain-объект `{ field: value }` и функцию-предикат.
 *
 * @param record live-запись.
 * @param filter выражение фильтра.
 * @returns `true`, если запись подходит.
 */
function matchesFilter(record: Record<AnyRecord>, filter: unknown): boolean {
    if (filter === undefined || filter === null) return true
    if (typeof filter === 'function') return (filter as (item: Record<AnyRecord>) => boolean)(record)
    if (Array.isArray(filter)) return filter.every((item) => matchesFilter(record, item))
    if (isObjectValue(filter)) {
        const field = filter.field
        const op = filter.op
        if (typeof field === 'string' && typeof op === 'string') {
            return matchesCondition(record, field, op, filter.value)
        }
        return Object.entries(filter).every(([name, value]) => matchesCondition(record, name, 'eq', value))
    }
    return false
}

/**
 * Локальный источник данных.
 *
 * @example
 * ```ts
 * const users = new Memory<UserData>({
 *     keyProperty: 'id',
 *     record: User,
 *     data: [{ id: 1, firstName: 'John' }],
 * })
 *
 * const data = await users.query(new Query().eq('firstName', 'John').limit(20))
 * data.getAll().getItems() // [{ id: 1, firstName: 'John' }]
 * ```
 *
 * @template T форма plain-данных записи.
 */
export class Memory<T extends object = AnyRecord> implements DataSource<T> {
    /** Внутренняя live-коллекция. */
    private _data: RecordSet<T>

    /** Класс записей. */
    private _record?: RecordConstructor<T>

    /** Класс коллекции. */
    private _listModule?: RecordSetConstructor<T>

    /** Ключевое поле из опций. */
    private _keyProperty?: string

    /** Копировать ли исходные данные. */
    private _clone: boolean

    /**
     * @param options исходные данные и настройки источника.
     */
    constructor(options: MemoryOptions<T> = {}) {
        this._record = options.record
        this._listModule = options.listModule
        this._keyProperty = options.keyProperty
        this._clone = options.clone !== false
        this._data = this._createSet(options.data, this._clone)
    }

    /**
     * Создаёт внутреннюю коллекцию из данных.
     *
     * @param data исходные данные.
     * @param clone копировать ли данные.
     * @returns live-коллекция.
     * @throws {TustenError} если `data` некорректного типа.
     */
    private _createSet(data: MemoryData<T> | undefined, clone: boolean): RecordSet<T> {
        const Ctor = (this._listModule ?? RecordSet) as unknown as RecordSetConstructor<T>
        const options = {
            record: this._record,
            keyProperty: this._keyProperty,
        }

        if (isRecordSet(data)) {
            if (!clone) return data as unknown as RecordSet<T>
            return new Ctor({ wire: cloneValue(data.toJSON()) as WireRecordSet, ...options })
        }

        if (RecordSet.isWire(data)) {
            return new Ctor({ wire: clone ? (cloneValue(data) as WireRecordSet) : data, ...options })
        }

        if (Array.isArray(data)) {
            return new Ctor({ rawData: clone ? (cloneValue(data) as unknown[]) : data, ...options })
        }

        if (data !== undefined) {
            throw new TustenError('Memory: data должен быть массивом, RecordSet или wire-набором')
        }

        return new Ctor({ ...options })
    }

    /**
     * Имя ключевого поля.
     *
     * @returns имя ключа или `''`.
     */
    private _keyName(): string {
        return this._keyProperty || this._data.getKeyProperty()
    }

    /**
     * Опции `DataSet` для ответов источника.
     *
     * @returns классы записи/коллекции и ключевое поле.
     */
    private _dataSetOptions(): {
        record?: RecordConstructor<T>
        listModule?: RecordSetConstructor<T>
        keyProperty?: string
    } {
        return {
            record: this._record,
            listModule: this._listModule,
            keyProperty: this._keyName() || undefined,
        }
    }

    /**
     * Создаёт `DataSet` из plain-ответа.
     *
     * @param rawData нормализованный ответ.
     * @returns транспортный контейнер.
     */
    private _makeDataSet(rawData: AnyRecord): DataSet {
        return new DataSet({
            rawData,
            ...this._dataSetOptions(),
        })
    }

    /**
     * Выборка записей.
     *
     * Фильтрует/сортирует копию, возвращает `{ items, total, meta }`.
     *
     * @param query фильтр/сортировка/пагинация.
     * @returns контейнер с коллекцией.
     * @throws {TustenError} если оператор фильтра неизвестен.
     */
    async query(query?: Query): Promise<DataSet> {
        const params = query?.toParams() ?? { orderBy: [], offset: 0, meta: {} }
        const records = this._data.getAll() as unknown as Record<AnyRecord>[]

        const filtered =
            params.filter === undefined ? records : records.filter((record) => matchesFilter(record, params.filter))

        const sorted = filtered.slice()
        const orderBy = params.orderBy ?? []
        if (orderBy.length > 0) {
            sorted.sort((left, right) => {
                for (const item of orderBy) {
                    const leftValue = left.get(item.field as never)
                    const rightValue = right.get(item.field as never)
                    const leftNull = leftValue === null || leftValue === undefined
                    const rightNull = rightValue === null || rightValue === undefined

                    if (leftNull || rightNull) {
                        if (leftNull && rightNull) continue
                        // nullPolicy: true — пустые в конце, false — в начале.
                        const nullLast = item.nullPolicy === true
                        return leftNull ? (nullLast ? 1 : -1) : nullLast ? -1 : 1
                    }

                    const result = compareValues(leftValue, rightValue)
                    if (result !== 0) return item.desc ? -result : result
                }
                return 0
            })
        }

        const total = sorted.length
        const offset = params.offset ?? 0
        const limit = params.limit
        const end = limit === undefined ? total : offset + limit
        const page = sorted.slice(offset, end)
        const more = end < total

        return this._makeDataSet({
            items: page.map((record) => record.getRawData()),
            total,
            more,
            meta: { total, more },
        })
    }

    /**
     * Одна запись по ключу.
     *
     * @param key значение ключевого поля.
     * @param meta дополнительные метаданные (зарезервировано).
     * @returns live-запись.
     * @throws {TustenError} если запись не найдена.
     */
    async read(key: unknown, meta?: object): Promise<Record<T>> {
        void meta

        const record = this._data.getRecordById(key)
        if (!record) {
            throw new TustenError(`Memory.read: запись с ключом "${String(key)}" не найдена`)
        }
        return record
    }

    /**
     * Создаёт запись и сразу добавляет её в коллекцию.
     *
     * Запись возвращается в состоянии `new`: `update` зафиксирует
     * изменения (`acceptChanges`) и не создаст дубликат при повторной записи.
     *
     * @param data данные новой записи.
     * @param meta дополнительные метаданные (зарезервировано).
     * @returns live-запись.
     */
    async create(data: Partial<T> | object = {}, meta?: object): Promise<Record<T>> {
        void meta

        const Ctor = (this._record ?? (Record as unknown as RecordConstructor<T>)) as RecordConstructor<T>
        const record = new Ctor({
            rawData: { ...(data as T) },
            keyProperty: this._keyName() || undefined,
            isNew: true,
        })

        this._data.add(record)
        return record
    }

    /**
     * Сохраняет изменения записи/коллекции.
     *
     * Существующая запись (по ключу) обновляется in-place, новая — добавляется.
     * После записи и у источника, и у памяти снимаются флаги изменений.
     *
     * @param data live-запись или коллекция.
     * @param meta дополнительные метаданные (зарезервировано).
     */
    async update(data: Record<T> | RecordSet<T>, meta?: object): Promise<void> {
        void meta

        const records: Record<T>[] = isRecordSet(data)
            ? (data.getAll() as Record<T>[])
            : isRecord(data)
              ? [data as unknown as Record<T>]
              : []

        for (const record of records) {
            const key = record.getKey()
            const existing =
                key === undefined
                    ? this._data.getAll().find((candidate) => valuesEqual(candidate.getRawData(), record.getRawData()))
                    : this._data.getRecordById(key)

            if (existing) {
                existing.set(record.getRawData() as Partial<T>)
                existing.acceptChanges()
            } else {
                this._data.add(record.getRawData())
            }

            record.acceptChanges()
        }
    }

    /**
     * Перемещает записи внутри локальной коллекции.
     *
     * `meta.parentProperty` меняет родителя (`position: 'on'` — только он),
     * иначе записи переставляются относительно `target` (`before`/`after`).
     *
     * @param items ключ или массив ключей.
     * @param target ключ целевой записи.
     * @param meta позиция и поле иерархии.
     */
    async move(items: unknown | unknown[], target: unknown, meta: MoveMeta = {}): Promise<void> {
        const keys = Array.isArray(items) ? items : [items]
        const moving = keys
            .map((key) => this._data.getRecordById(key))
            .filter((record): record is Record<T> => Boolean(record))
        if (moving.length === 0) return

        if (meta.parentProperty) {
            for (const record of moving) record.set(meta.parentProperty as never, target as never)
        }

        const position = meta.position ?? 'after'
        if (position === 'on') return

        const targetRecord = this._data.getRecordById(target)
        if (!targetRecord) return
        const targetKey = targetRecord.getKey()

        // Сначала убираем перемещаемые записи, чтобы индекс target был
        // посчитан уже без них.
        for (const record of moving) this._data.remove(record)

        const current = this._data.getAll()
        // Кэш записей может пересоздать обёртки, поэтому ищем по ключу,
        // а не по ссылке.
        const targetIndex = current.findIndex((record) => record.getKey() === targetKey)
        if (targetIndex === -1) return

        const insertAt = position === 'before' ? targetIndex : targetIndex + 1
        for (let index = 0; index < moving.length; index += 1) {
            this._data.add(moving[index], insertAt + index)
        }
    }

    /**
     * Удаляет записи по ключам.
     *
     * @param keys ключ или массив ключей.
     * @param meta дополнительные метаданные (зарезервировано).
     */
    async destroy(keys: unknown | unknown[], meta?: object): Promise<void> {
        void meta

        const list = Array.isArray(keys) ? keys : [keys]
        for (const key of list) {
            const record = this._data.getRecordById(key)
            if (record) this._data.remove(record)
        }
    }

    /**
     * Live-записи источника.
     *
     * @returns массив записей в порядке хранения.
     */
    getData(): Record<T>[] {
        return this._data.getAll() as Record<T>[]
    }

    /**
     * Wire-представление источника.
     *
     * @returns `{ _type: 'memory', options }`; данные — wire-набор, `record` —
     * `entityName` класса.
     */
    toJSON(): SerializedMemory {
        const wire = this._data.toJSON()
        const options: SerializedMemoryOptions = {
            data: wire,
            clone: this._clone,
        }

        const keyProperty = this._keyName()
        if (keyProperty) options.keyProperty = keyProperty

        const recordName = this._record?.entityName ?? wire._record
        if (recordName) options.record = recordName

        return { _type: 'memory', options }
    }

    /**
     * Проверяет wire-представление `Memory`.
     *
     * @param value проверяемое значение.
     * @returns `true` для wire-`Memory`.
     */
    static isWire(value: unknown): value is SerializedMemory {
        return isWireMemory(value)
    }

    /**
     * Восстанавливает источник из wire.
     *
     * @param data wire-представление.
     * @returns новый `Memory`.
     * @throws {TustenError} если `data` — не wire-`Memory`.
     */
    static fromWire<T extends object = AnyRecord>(data: SerializedMemory): Memory<T> {
        if (!isWireMemory(data)) {
            throw new TustenError("Memory.fromWire: ожидался wire-объект { _type: 'memory' }")
        }

        const options = data.options
        let record: RecordConstructor<T> | undefined

        if (options.record) {
            record = getEntityType(options.record) as RecordConstructor<T> | undefined
            if (!record && process.env.NODE_ENV !== 'production') {
                console.warn(`[tusten] Memory.fromWire: сущность "${options.record}" не зарегистрирована`)
            }
        }

        return new Memory<T>({
            data: options.data as MemoryData<T> | undefined,
            keyProperty: options.keyProperty,
            record,
            clone: options.clone,
        })
    }
}

markBrand(Memory.prototype, MEMORY_BRAND)

registerWireType('memory', (wire) => Memory.fromWire(wire as unknown as SerializedMemory))
