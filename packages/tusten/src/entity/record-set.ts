/**
 * `RecordSet` — live-коллекция записей поверх wire-данных.
 *
 * Wire-строки (`d`) и общая схема (`s`) хранятся по ссылке, поэтому
 * `toJSON()` отдаёт wire за O(1), а `Record`, созданные через `at()`,
 * пишут изменения прямо в строку коллекции. Подписка на дочерние записи
 * прокидывает мутации в `RecordSet._notify()`, поэтому `useRecordSet`
 * ререндерится и на `record.set(...)`.
 *
 * @module entity/record-set
 */

import { TustenError } from '../core/errors'
import { Base } from './base'
import { markBrand, RECORD_SET_BRAND } from './brand'
import { createField, createFieldForValue } from './field'
import type { Field } from './field'
import { isRecord } from './guards'
import { Record } from './record'
import type { RecordConstructor } from './record'
import { getEntityType, registerWireType } from './registry'
import {
    isObjectValue,
    isWireRecord,
    isWireRecordSet,
    type AnyRecord,
    type RecordState,
    type ResponseMeta,
    type WireRecord,
    type WireRecordSet,
} from './wire'

/** Опции конструктора `RecordSet`. */
export interface RecordSetOptions<T extends object = AnyRecord> {
    /** Готовый wire (используется как есть, без клонирования). */
    wire?: WireRecordSet
    /** Plain-строки: из них строится wire и auto-schema. */
    rawData?: unknown[]
    /** Явная схема полей (порядок сохраняется). */
    fields?: Field[]
    /** Класс записей коллекции. */
    record?: RecordConstructor<T>
    /** Ключевое поле. Если не задано — `_record`/схема → `id` → `Id`. */
    keyProperty?: string
    /** Метаданные ответа источника. */
    meta?: ResponseMeta
}

/** Конструктор класса коллекции. */
export interface RecordSetConstructor<T extends object = AnyRecord> {
    /** Создаёт коллекцию. */
    new (options?: RecordSetOptions<T>): RecordSet<T>
}

/** Опции `RecordSet.fromWire`. */
export interface RecordSetFromWireOptions<T extends object = AnyRecord> {
    /** Ключевое поле. */
    keyProperty?: string
    /** Явный класс записей (приоритетнее `_record`). */
    record?: RecordConstructor<T>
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
 * Клонирует wire-значение (массивы/plain-объекты/`Date`).
 *
 * @param value значение.
 * @returns независимая копия.
 */
function cloneWireValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(cloneWireValue)
    if (value instanceof Date) return new Date(value.getTime())
    if (isPlainObject(value)) {
        const copy: AnyRecord = {}
        for (const [key, nested] of Object.entries(value)) copy[key] = cloneWireValue(nested)
        return copy
    }
    return value
}

/**
 * Клонирует wire-коллекцию для snapshot'а `resetChanges`.
 *
 * @param wire исходный wire.
 * @returns независимая копия.
 */
function cloneWireRecordSet(wire: WireRecordSet): WireRecordSet {
    const copy: WireRecordSet = {
        _type: 'recordset',
        d: wire.d.map((row) => row.map(cloneWireValue)),
        s: wire.s.map((schema) => ({ ...schema })),
    }
    if (wire._record !== undefined) copy._record = wire._record
    if (wire.meta) copy.meta = cloneWireValue(wire.meta) as ResponseMeta
    if (wire.i) copy.i = cloneWireValue(wire.i) as { [index: string]: AnyRecord }
    return copy
}

/**
 * Сравнивает два wire-значения.
 *
 * @param left первое значение.
 * @param right второе значение.
 * @returns `true`, если значения эквивалентны.
 */
function wireEquals(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) return true
    if (Array.isArray(left) && Array.isArray(right)) {
        if (left.length !== right.length) return false
        for (let i = 0; i < left.length; i += 1) {
            if (!wireEquals(left[i], right[i])) return false
        }
        return true
    }
    if (isObjectValue(left) && isObjectValue(right)) {
        const leftKeys = Object.keys(left)
        const rightKeys = Object.keys(right)
        if (leftKeys.length !== rightKeys.length) return false
        for (const key of leftKeys) {
            if (!Object.prototype.hasOwnProperty.call(right, key)) return false
            if (!wireEquals(left[key], right[key])) return false
        }
        return true
    }
    return false
}

/**
 * Строит объект instance-state по индексам строк.
 *
 * @param states состояние записей в порядке строк.
 * @returns объект `i` или `undefined`, если состояний нет.
 */
function buildInstanceState(states: Array<AnyRecord | null | undefined>): { [index: string]: AnyRecord } | undefined {
    const result: { [index: string]: AnyRecord } = {}
    for (let i = 0; i < states.length; i += 1) {
        const state = states[i]
        if (state && Object.keys(state).length > 0) result[String(i)] = { ...state }
    }
    return Object.keys(result).length > 0 ? result : undefined
}

/**
 * Live-коллекция записей.
 *
 * @example
 * ```ts
 * const users = new RecordSet<UserData>({
 *     record: User,
 *     rawData: [
 *         { id: 1, firstName: 'John' },
 *         { id: 2, firstName: 'Jane' },
 *     ],
 * })
 *
 * users.at(0)?.set('firstName', 'Johnny')
 * users.getItems() // [{ id: 1, firstName: 'Johnny' }, ...]
 * ```
 *
 * @template T форма plain-данных записи.
 */
export class RecordSet<T extends object = AnyRecord> extends Base<WireRecordSet> {
    /** Wire-хранилище коллекции (JSON-safe). */
    protected _$rawData!: WireRecordSet

    /** Поля в порядке wire-схемы. */
    protected _fields: Field[] = []

    /** Имя поля → индекс в `d[row]`/`s`. */
    protected _index: { [name: string]: number } = {}

    /** Ленивый кеш live-записей по индексу строки. */
    protected _recordCache: Map<number, Record<T>> = new Map()

    /** Отписки от дочерних записей. */
    private _recordUnsubscribers: Map<number, () => void> = new Map()

    /** Wire на момент последнего `acceptChanges`/создания. */
    private _acceptedWire!: WireRecordSet

    /** Ключевое поле из опций. */
    private _keyPropertyOption?: string

    /** Класс записей коллекции. */
    private _record?: RecordConstructor<T>

    /** Есть ли структурные изменения (`add`/`remove`/`setItems`/meta). */
    private _structuralChanged: boolean = false

    /** Коллекция помечена удалённой. */
    private _deleted: boolean = false

    /** Идёт bulk-операция: дочерние `_notify` не дублируются. */
    private _bulk: boolean = false

    /**
     * @param options wire, plain-строки или пустая коллекция.
     * @throws {TustenError} если передан некорректный wire.
     */
    constructor(options: RecordSetOptions<T> = {}) {
        super()
        this._keyPropertyOption = options.keyProperty
        this._record = options.record

        if (options.wire) {
            this._initFromWire(options.wire, options)
        } else {
            this._initFromRawData(options.rawData, options)
        }

        this._acceptedWire = cloneWireRecordSet(this._$rawData)
    }

    /**
     * Инициализация из wire.
     *
     * @param wire wire-коллекция (используется по ссылке).
     * @param options опции конструктора.
     */
    private _initFromWire(wire: WireRecordSet, options: RecordSetOptions<T>): void {
        if (!isWireRecordSet(wire)) {
            throw new TustenError("RecordSet: ожидался wire-объект { _type: 'recordset', d, s }")
        }

        this._$rawData = wire

        if (this._record?.entityName) {
            this._$rawData._record = this._record.entityName
        } else if (!this._record && this._$rawData._record) {
            this._record = getEntityType(this._$rawData._record) as RecordConstructor<T> | undefined
        }

        if (options.meta) this._$rawData.meta = { ...(this._$rawData.meta ?? {}), ...options.meta }
        this._rebuildFields()
    }

    /**
     * Инициализация из plain-массива.
     *
     * @param rawData строки данных.
     * @param options опции конструктора.
     */
    private _initFromRawData(rawData: unknown[] | undefined, options: RecordSetOptions<T>): void {
        if (rawData !== undefined && !Array.isArray(rawData)) {
            throw new TustenError('RecordSet: rawData должен быть массивом')
        }

        const built = this._buildFromItems(rawData ?? [], options.fields)
        const wire: WireRecordSet = {
            _type: 'recordset',
            d: built.rows,
            s: built.fields.map((field) => field.toSchema()),
        }
        const recordName = options.record?.entityName ?? built.recordName
        if (recordName) wire._record = recordName
        if (options.meta) wire.meta = { ...options.meta }
        if (built.instanceStates) wire.i = built.instanceStates

        this._$rawData = wire
        if (!this._record && wire._record) {
            this._record = getEntityType(wire._record) as RecordConstructor<T> | undefined
        }
        this._rebuildFields()
    }

    /**
     * Строит схему и строки из plain-данных/записей/wire.
     *
     * @param items элементы.
     * @param explicitFields явная схема.
     * @returns поля, строки, instance-state и имя сущности.
     */
    private _buildFromItems(
        items: unknown[],
        explicitFields: Field[] | undefined,
    ): {
        fields: Field[]
        rows: unknown[][]
        instanceStates: { [index: string]: AnyRecord } | undefined
        recordName?: string
    } {
        const orderedNames: string[] = []
        const fieldMap: Map<string, Field> = new Map()
        const samples: Map<string, unknown> = new Map()
        let recordName: string | undefined

        const addField = (field: Field): void => {
            const name = field.getName()
            if (fieldMap.has(name)) return
            fieldMap.set(name, field)
            orderedNames.push(name)
        }
        const addSample = (name: string, value: unknown): void => {
            if (!samples.has(name) || samples.get(name) === undefined) samples.set(name, value)
        }

        for (const field of explicitFields ?? []) addField(field)

        for (const item of items) {
            if (isRecord(item)) {
                const wire = item.toJSON()
                recordName = recordName ?? wire._entity
                for (const schema of wire.s) addField(createField(schema))
            } else if (isWireRecord(item)) {
                recordName = recordName ?? item._entity
                for (const schema of item.s) addField(createField(schema))
            } else if (Array.isArray(item)) {
                // Позиционные строки требуют явной схемы: имя поля взять неоткуда.
                if (!explicitFields || explicitFields.length === 0) {
                    throw new TustenError('RecordSet: для массива-строки нужна явная схема fields')
                }
            } else if (isObjectValue(item)) {
                for (const [name, value] of Object.entries(item)) addSample(name, value)
            } else {
                throw new TustenError('RecordSet: элементы rawData должны быть объектами, Record или wire-record')
            }
        }

        for (const [name, value] of samples) {
            if (!fieldMap.has(name)) addField(createFieldForValue(name, value))
        }

        const fields = orderedNames.map((name) => fieldMap.get(name)!)
        const rows: unknown[][] = []
        const states: Array<AnyRecord | null> = []

        for (const item of items) {
            rows.push(this._buildRow(item, fields))
            if (isRecord(item)) {
                states.push(item.getInstanceState())
            } else if (isWireRecord(item)) {
                states.push(item.i ?? null)
            } else {
                states.push(null)
            }
        }

        return {
            fields,
            rows,
            instanceStates: buildInstanceState(states),
            recordName,
        }
    }

    /**
     * Строит wire-строку из одного элемента.
     *
     * @param item plain-объект, `Record`, wire-запись или массив.
     * @param fields схема полей.
     * @returns значения строки.
     */
    private _buildRow(item: unknown, fields: Field[]): unknown[] {
        const row: unknown[] = []

        if (isRecord(item) || isWireRecord(item)) {
            const wire = isRecord(item) ? item.toJSON() : item
            const values: Map<string, unknown> = new Map()
            for (let i = 0; i < wire.s.length; i += 1) values.set(wire.s[i].n, wire.d[i])

            for (const field of fields) {
                const name = field.getName()
                if (values.has(name)) {
                    row.push(field.serialize(field.deserialize(values.get(name))))
                } else if (isRecord(item) && item.has(name)) {
                    row.push(field.serialize(item.get(name)))
                } else {
                    row.push(field.serialize(undefined))
                }
            }
            return row
        }

        if (Array.isArray(item)) {
            for (let i = 0; i < fields.length; i += 1) row.push(fields[i].serialize(item[i]))
            return row
        }

        const plain = item as AnyRecord
        for (const field of fields) {
            const name = field.getName()
            const value = Object.prototype.hasOwnProperty.call(plain, name) ? plain[name] : undefined
            row.push(field.serialize(value))
        }
        return row
    }

    /**
     * Пересобирает `_fields`/`_index` из wire-схемы.
     */
    private _rebuildFields(): void {
        this._fields = this._$rawData.s.map((schema) => createField(schema))
        this._index = {}
        for (let i = 0; i < this._fields.length; i += 1) {
            this._index[this._fields[i].getName()] = i
        }
    }

    /**
     * Лениво находит класс записей по `_record`.
     *
     * Нужно для `hydrateFromState`: модуль с `defineRecord` может загрузиться
     * после создания коллекции, но до первого `at()/getAll()`.
     *
     * @returns конструктор записи или `undefined`.
     */
    private _resolveRecordType(): RecordConstructor<T> | undefined {
        if (!this._record && this._$rawData._record) {
            this._record = getEntityType(this._$rawData._record) as RecordConstructor<T> | undefined
        }
        return this._record
    }

    /**
     * Синхронизирует `_fields` с wire-схемой и выравнивает строки.
     */
    private _syncFields(): void {
        const width = this._$rawData.s.length
        if (this._fields.length === width) return

        for (const row of this._$rawData.d) {
            while (row.length < width) row.push(null)
            if (row.length > width) row.length = width
        }
        this._rebuildFields()
    }

    /**
     * Проверяет, что запись подходит под фильтр `each`.
     *
     * @param record запись.
     * @param state `RecordState`, массив состояний или объект-фильтр.
     * @returns `true`, если запись подходит.
     */
    private _matchesState(record: Record<T>, state?: RecordState | object): boolean {
        if (state === undefined || state === null) return true
        if (typeof state === 'string') {
            return record.getState() === state
        }
        if (Array.isArray(state)) {
            return state.includes(record.getState())
        }
        if (isObjectValue(state)) {
            for (const [name, value] of Object.entries(state)) {
                if (!Object.is(record.get(name as keyof T & string), value)) return false
            }
            return true
        }
        return true
    }

    /**
     * Создаёт (или достаёт из кеша) live-запись строки.
     *
     * @param index индекс строки.
     * @returns live-запись.
     */
    protected _recordAt(index: number): Record<T> {
        const cached = this._recordCache.get(index)
        if (cached) return cached

        this._syncFields()
        const row = this._$rawData.d[index]
        const rowWire: WireRecord = {
            _type: 'record',
            d: row,
            s: this._$rawData.s,
            f: 0,
            n: false,
            del: false,
        }
        if (this._$rawData._record) rowWire._entity = this._$rawData._record
        const state = this._$rawData.i?.[String(index)]
        if (state) rowWire.i = state

        const Ctor = (this._resolveRecordType() ?? Record) as RecordConstructor<T>
        const record = new Ctor({ wire: rowWire, keyProperty: this.getKeyProperty() })
        const unsubscribe = record.subscribe(() => this._onRecordChanged(index, record))
        this._recordUnsubscribers.set(index, unsubscribe)
        this._recordCache.set(index, record)
        return record
    }

    /**
     * Реакция на мутацию дочерней записи.
     *
     * @param index индекс строки.
     * @param record изменённая запись.
     */
    private _onRecordChanged(index: number, record: Record<T>): void {
        const state = record.getInstanceState()
        if (state && Object.keys(state).length > 0) {
            if (!this._$rawData.i) this._$rawData.i = {}
            this._$rawData.i[String(index)] = state
        } else if (this._$rawData.i) {
            delete this._$rawData.i[String(index)]
            if (Object.keys(this._$rawData.i).length === 0) delete this._$rawData.i
        }

        this._syncFields()
        if (!this._bulk) this._notify()
    }

    /**
     * Отписывается от дочерних записей и очищает кеш.
     *
     * Обязательно после любой структурной операции: индексы строк меняются,
     * а кешированные записи продолжают держать ссылку на старую строку.
     */
    private _clearRecordCache(): void {
        for (const unsubscribe of this._recordUnsubscribers.values()) unsubscribe()
        this._recordUnsubscribers.clear()
        this._recordCache.clear()
    }

    /**
     * Добавляет новые поля из элемента в схему коллекции.
     *
     * @param item plain-объект, `Record` или wire-запись.
     */
    private _mergeItemSchema(item: unknown): void {
        if (isRecord(item)) {
            const wire = item.toJSON()
            if (!this._record) this._record = item.constructor as RecordConstructor<T>
            if (!this._$rawData._record && wire._entity) this._$rawData._record = wire._entity
            for (const field of item.getModels()) this._addField(createField(field.toSchema()))
            return
        }

        if (isWireRecord(item)) {
            if (!this._$rawData._record && item._entity) this._$rawData._record = item._entity
            if (!this._record && item._entity) {
                this._record = getEntityType(item._entity) as RecordConstructor<T> | undefined
            }
            for (const schema of item.s) this._addField(createField(schema))
            return
        }

        if (isObjectValue(item)) {
            for (const [name, value] of Object.entries(item)) {
                if (this._index[name] === undefined) this._addField(createFieldForValue(name, value))
            }
        }
    }

    /**
     * Добавляет поле в схему и выравнивает существующие строки.
     *
     * @param field новое поле.
     */
    private _addField(field: Field): void {
        const name = field.getName()
        if (this._index[name] !== undefined) return

        this._syncFields()
        const index = this._fields.length
        this._fields.push(field)
        this._$rawData.s.push(field.toSchema())
        for (const row of this._$rawData.d) {
            while (row.length <= index) row.push(field.serialize(undefined))
        }
        this._index[name] = index
    }

    /**
     * Собирает wire-строку из элемента с учётом текущей схемы.
     *
     * @param item plain-объект, `Record`, wire-запись или массив.
     * @returns значения строки.
     */
    private _rowFromItem(item: unknown): unknown[] {
        return this._buildRow(item, this._fields)
    }

    /**
     * Вставляет строки в коллекцию.
     *
     * @param items элементы.
     * @param at индекс вставки.
     */
    private _insertItems(items: Array<T | Record<T>>, at: number): void {
        for (const item of items) this._mergeItemSchema(item)
        this._syncFields()

        const rows: unknown[][] = []
        const states: Array<AnyRecord | null> = []
        for (const item of items) {
            rows.push(this._rowFromItem(item))
            if (isRecord(item)) {
                states.push(item.getInstanceState())
            } else if (isWireRecord(item)) {
                states.push(item.i ?? null)
            } else {
                states.push(null)
            }
        }

        const start = Math.max(0, Math.min(at, this._$rawData.d.length))
        this._$rawData.d.splice(start, 0, ...rows)
        this._shiftInstanceStates(start, rows.length)

        for (let offset = 0; offset < states.length; offset += 1) {
            const state = states[offset]
            if (!state || Object.keys(state).length === 0) continue
            if (!this._$rawData.i) this._$rawData.i = {}
            this._$rawData.i[String(start + offset)] = { ...state }
        }
        if (this._$rawData.i && Object.keys(this._$rawData.i).length === 0) delete this._$rawData.i

        this._structuralChanged = true
        this._clearRecordCache()
        this._notify()
    }

    /**
     * Сдвигает индексы instance-state при вставке строк.
     *
     * @param start индекс вставки.
     * @param count количество вставленных строк.
     */
    private _shiftInstanceStates(start: number, count: number): void {
        const state = this._$rawData.i
        if (!state) return

        const next: { [index: string]: AnyRecord } = {}
        for (const [key, value] of Object.entries(state)) {
            const index = Number(key)
            if (!Number.isInteger(index)) continue
            next[String(index >= start ? index + count : index)] = value
        }
        this._$rawData.i = next
    }

    /**
     * Удаляет instance-state удалённых строк.
     *
     * @param start индекс удаления.
     * @param count количество удалённых строк.
     */
    private _removeInstanceStates(start: number, count: number): void {
        const state = this._$rawData.i
        if (!state) return

        const next: { [index: string]: AnyRecord } = {}
        for (const [key, value] of Object.entries(state)) {
            const index = Number(key)
            if (!Number.isInteger(index)) continue
            if (index >= start && index < start + count) continue
            next[String(index > start ? index - count : index)] = value
        }
        if (Object.keys(next).length > 0) this._$rawData.i = next
        else delete this._$rawData.i
    }

    /**
     * Находит индекс строки по элементу.
     *
     * @param item plain-объект, `Record` или wire-запись.
     * @returns индекс или `-1`.
     */
    private _findIndex(item: unknown): number {
        if (isRecord(item)) {
            const target = item as unknown as Record<T>
            for (const [index, record] of this._recordCache) {
                if (record === target) return index
            }
            const wire = item.toJSON()
            for (let i = 0; i < this._$rawData.d.length; i += 1) {
                if (this._$rawData.d[i] === wire.d) return i
            }
            const key = item.getKey()
            if (key !== undefined) {
                const byKey = this._indexOfKey(key)
                if (byKey !== -1) return byKey
            }
            return this._indexOfPlain(item.getRawData())
        }

        if (isWireRecord(item)) {
            for (let i = 0; i < this._$rawData.d.length; i += 1) {
                if (this._$rawData.d[i] === item.d) return i
            }
            return this._indexOfPlain(
                Object.fromEntries(item.s.map((schema, position) => [schema.n, item.d[position]])),
            )
        }

        if (Array.isArray(item)) {
            for (let i = 0; i < this._$rawData.d.length; i += 1) {
                const row = this._$rawData.d[i]
                if (row.length !== item.length) continue
                let match = true
                for (let fi = 0; fi < this._fields.length; fi += 1) {
                    if (!wireEquals(row[fi], this._fields[fi].serialize(item[fi]))) {
                        match = false
                        break
                    }
                }
                if (match) return i
            }
            return -1
        }

        if (isObjectValue(item)) return this._indexOfPlain(item)
        return -1
    }

    /**
     * Индекс поля по имени.
     *
     * @param name имя поля.
     * @returns индекс или `-1`.
     */
    private _fieldIndex(name: string): number {
        return this._index[name] ?? -1
    }

    /**
     * Находит строку по ключу.
     *
     * @param key значение ключа.
     * @returns индекс или `-1`.
     */
    private _indexOfKey(key: unknown): number {
        if (key === undefined) return -1
        const name = this.getKeyProperty()
        if (!name) return -1
        const fieldIndex = this._fieldIndex(name)
        if (fieldIndex === -1) return -1

        const wireKey = this._fields[fieldIndex].serialize(key)
        for (let i = 0; i < this._$rawData.d.length; i += 1) {
            if (Object.is(this._$rawData.d[i][fieldIndex], wireKey)) return i
        }
        return -1
    }

    /**
     * Находит строку по plain-данным.
     *
     * @param plain данные записи.
     * @returns индекс или `-1`.
     */
    private _indexOfPlain(plain: AnyRecord): number {
        const keyName = this.getKeyProperty()
        if (keyName && Object.prototype.hasOwnProperty.call(plain, keyName)) {
            const byKey = this._indexOfKey(plain[keyName])
            if (byKey !== -1) return byKey
        }

        for (let i = 0; i < this._$rawData.d.length; i += 1) {
            const row = this._$rawData.d[i]
            let match = true
            for (let fi = 0; fi < this._fields.length; fi += 1) {
                const name = this._fields[fi].getName()
                const value = Object.prototype.hasOwnProperty.call(plain, name) ? plain[name] : undefined
                if (!wireEquals(row[fi], this._fields[fi].serialize(value))) {
                    match = false
                    break
                }
            }
            if (match) return i
        }
        return -1
    }

    /**
     * Plain-строки (только загруженные).
     *
     * @returns массив plain-объектов.
     */
    getItems(): T[] {
        this._syncFields()
        const result: T[] = []
        for (let i = 0; i < this._$rawData.d.length; i += 1) {
            result.push(this._rowToPlain(this._$rawData.d[i]))
        }
        return result
    }

    /**
     * Алиас `getItems`.
     *
     * @returns массив plain-объектов.
     */
    getRawData(): T[] {
        return this.getItems()
    }

    /**
     * Материализует plain-объект из wire-строки.
     *
     * @param row wire-строка.
     * @returns plain-объект.
     */
    private _rowToPlain(row: unknown[]): T {
        const result: AnyRecord = {}
        for (let i = 0; i < this._fields.length; i += 1) {
            result[this._fields[i].getName()] = this._fields[i].deserialize(row[i])
        }
        return result as T
    }

    /**
     * Количество записей на сервере.
     *
     * @returns `meta.total` или число загруженных строк.
     */
    getCount(): number {
        const total = this._$rawData.meta?.total
        return typeof total === 'number' ? total : this._$rawData.d.length
    }

    /**
     * Метаданные ответа.
     *
     * @returns объект `meta` (или пустой объект).
     */
    getMetaData(): ResponseMeta {
        return this._$rawData.meta ?? {}
    }

    /**
     * Имя ключевого поля.
     *
     * Порядок: опция конструктора → `_keyProperty` класса → `id` → `Id` → `''`.
     *
     * @returns имя ключа.
     */
    getKeyProperty(): string {
        if (this._keyPropertyOption) return this._keyPropertyOption

        const record = this._resolveRecordType()
        const proto = (record as unknown as { prototype?: { _keyProperty?: string } } | undefined)?.prototype
        if (proto && typeof proto._keyProperty === 'string' && proto._keyProperty) {
            return proto._keyProperty
        }
        if (this._index.id !== undefined) return 'id'
        if (this._index.Id !== undefined) return 'Id'
        return ''
    }

    /**
     * Схема полей коллекции.
     *
     * @returns копия массива `Field`.
     */
    getFields(): Field[] {
        return [...this._fields]
    }

    /**
     * Запись по индексу.
     *
     * @param index индекс строки.
     * @returns live-запись или `undefined`.
     */
    at(index: number): Record<T> | undefined {
        if (!Number.isInteger(index) || index < 0 || index >= this._$rawData.d.length) return undefined
        return this._recordAt(index)
    }

    /**
     * Все live-записи коллекции.
     *
     * @returns массив записей.
     */
    getAll(): Record<T>[] {
        const result: Record<T>[] = []
        for (let i = 0; i < this._$rawData.d.length; i += 1) result.push(this._recordAt(i))
        return result
    }

    /**
     * Запись по ключу.
     *
     * @param key значение ключевого поля.
     * @returns live-запись или `undefined`.
     */
    getRecordById(key: unknown): Record<T> | undefined {
        const index = this._indexOfKey(key)
        return index === -1 ? undefined : this._recordAt(index)
    }

    /**
     * Итерирует записи.
     *
     * Цикл идёт по загруженным строкам (`d.length`), а не по `getCount()`:
     * при пагинации `meta.total` больше загруженного. `index` — порядковый
     * номер среди подходящих под `state`.
     *
     * @param cb колбэк `(record, index, collection)`.
     * @param state фильтр по состоянию/полям.
     * @param context `this` для колбэка.
     */
    each(
        cb: (record: Record<T>, index: number, collection: RecordSet<T>) => void,
        state?: RecordState | object,
        context?: object,
    ): void {
        let ordinal = 0
        for (let i = 0; i < this._$rawData.d.length; i += 1) {
            const record = this._recordAt(i)
            if (!this._matchesState(record, state)) continue
            cb.call(context, record, ordinal, this)
            ordinal += 1
        }
    }

    /**
     * Преобразует каждую запись.
     *
     * @param cb колбэк.
     * @returns массив результатов.
     */
    map<R>(cb: (record: Record<T>, index: number, collection: RecordSet<T>) => R): R[] {
        const result: R[] = []
        for (let i = 0; i < this._$rawData.d.length; i += 1) {
            result.push(cb(this._recordAt(i), i, this))
        }
        return result
    }

    /**
     * Фильтрует записи.
     *
     * @param cb предикат.
     * @returns массив подходящих записей.
     */
    filter(cb: (record: Record<T>, index: number) => boolean): Record<T>[] {
        const result: Record<T>[] = []
        for (let i = 0; i < this._$rawData.d.length; i += 1) {
            const record = this._recordAt(i)
            if (cb(record, i)) result.push(record)
        }
        return result
    }

    /**
     * Сортирует копию записей.
     *
     * Коллекция не мутирует: wire-порядок строк остаётся прежним.
     *
     * @param cmp компаратор.
     * @returns отсортированный массив записей.
     */
    sort(cmp: (a: Record<T>, b: Record<T>) => number): Record<T>[] {
        return this.getAll().sort(cmp)
    }

    /**
     * Добавляет запись.
     *
     * @param item plain-объект или live-запись.
     * @param index индекс вставки (по умолчанию — в конец).
     */
    add(item: T | Record<T>, index?: number): void {
        this._insertItems([item], index ?? this._$rawData.d.length)
    }

    /**
     * Добавляет несколько записей.
     *
     * @param items элементы.
     * @param index индекс вставки (по умолчанию — в конец).
     */
    addAll(items: Array<T | Record<T>>, index?: number): void {
        if (items.length === 0) return
        this._insertItems(items, index ?? this._$rawData.d.length)
    }

    /**
     * Удаляет запись из wire.
     *
     * @param item plain-объект или live-запись.
     */
    remove(item: T | Record<T>): void {
        const index = this._findIndex(item)
        if (index === -1) return

        this._$rawData.d.splice(index, 1)
        this._removeInstanceStates(index, 1)
        this._structuralChanged = true
        this._clearRecordCache()
        this._notify()
    }

    /** Удаляет все строки. */
    removeAll(): void {
        this._$rawData.d.length = 0
        delete this._$rawData.i
        this._structuralChanged = true
        this._clearRecordCache()
        this._notify()
    }

    /** Алиас `removeAll`. */
    clear(): void {
        this.removeAll()
    }

    /**
     * Заменяет содержимое коллекции.
     *
     * @param items новые элементы.
     */
    setItems(items: T[]): void {
        for (const item of items) this._mergeItemSchema(item)
        this._syncFields()

        const rows: unknown[][] = []
        const states: Array<AnyRecord | null> = []
        for (const item of items) {
            rows.push(this._rowFromItem(item))
            if (isRecord(item)) {
                states.push(item.getInstanceState())
            } else if (isWireRecord(item)) {
                states.push(item.i ?? null)
            } else {
                states.push(null)
            }
        }

        this._$rawData.d.length = 0
        this._$rawData.d.push(...rows)
        const instance = buildInstanceState(states)
        if (instance) this._$rawData.i = instance
        else delete this._$rawData.i

        this._structuralChanged = true
        this._clearRecordCache()
        this._notify()
    }

    /**
     * Обновляет метаданные.
     *
     * @param meta частичные метаданные.
     */
    setMetaData(meta: Partial<ResponseMeta>): void {
        this._$rawData.meta = { ...(this._$rawData.meta ?? {}), ...meta }
        this._structuralChanged = true
        this._notify()
    }

    /** Помечает все записи удалёнными. */
    delete(): void {
        if (this._deleted) return
        this._deleted = true
        this._bulk = true
        try {
            for (let i = 0; i < this._$rawData.d.length; i += 1) this._recordAt(i).delete()
        } finally {
            this._bulk = false
        }
        this._notify()
    }

    /** Снимает пометку удаления со всех записей. */
    undelete(): void {
        if (!this._deleted) return
        this._deleted = false
        this._bulk = true
        try {
            for (let i = 0; i < this._$rawData.d.length; i += 1) this._recordAt(i).undelete()
        } finally {
            this._bulk = false
        }
        this._notify()
    }

    /**
     * Удалена ли коллекция.
     *
     * @returns `true` после `delete()` до `undelete()`/`acceptChanges()`.
     */
    isDeleted(): boolean {
        return this._deleted
    }

    /**
     * Есть ли несохранённые изменения.
     *
     * @returns `true` при структурных изменениях или изменениях записей.
     */
    isChanged(): boolean {
        if (this._deleted || this._structuralChanged) return true
        for (const record of this._recordCache.values()) {
            if (record.isChanged()) return true
        }
        return false
    }

    /**
     * Состояние коллекции.
     *
     * @returns `deleted` → `changed` → `clean`.
     */
    getState(): RecordState {
        if (this._deleted) return 'deleted'
        if (this.isChanged()) return 'changed'
        return 'clean'
    }

    /**
     * Фиксирует изменения всех записей и обновляет snapshot.
     */
    acceptChanges(): void {
        this._bulk = true
        try {
            for (const record of [...this._recordCache.values()]) record.acceptChanges()
        } finally {
            this._bulk = false
        }
        this._structuralChanged = false
        this._deleted = false
        this._acceptedWire = cloneWireRecordSet(this._$rawData)
        this._notify()
    }

    /**
     * Откатывает изменения к последнему `acceptChanges`/созданию.
     */
    resetChanges(): void {
        const snapshot = this._acceptedWire

        this._$rawData.d.length = 0
        for (const row of snapshot.d) this._$rawData.d.push(row.map(cloneWireValue))

        this._$rawData.s.length = 0
        for (const schema of snapshot.s) this._$rawData.s.push({ ...schema })

        if (snapshot._record !== undefined) this._$rawData._record = snapshot._record
        else delete this._$rawData._record

        if (snapshot.meta) this._$rawData.meta = cloneWireValue(snapshot.meta) as ResponseMeta
        else delete this._$rawData.meta

        if (snapshot.i) this._$rawData.i = cloneWireValue(snapshot.i) as { [index: string]: AnyRecord }
        else delete this._$rawData.i

        this._structuralChanged = false
        this._deleted = false
        this._rebuildFields()
        this._clearRecordCache()
        this._notify()
    }

    /**
     * Wire-представление (O(1), без копирования).
     *
     * @returns wire.
     */
    toJSON(): WireRecordSet {
        return this._$rawData
    }

    /**
     * Wire-представление (алиас `toJSON`).
     *
     * @returns wire.
     */
    toWire(): WireRecordSet {
        return this._$rawData
    }

    /**
     * Освобождает подписки дочерних записей.
     */
    override destroy(): void {
        if (this.isDestroyed()) return
        this._clearRecordCache()
        super.destroy()
    }

    /**
     * Проверяет wire-коллекцию.
     *
     * @param value проверяемое значение.
     * @returns `true`, если это wire-коллекция.
     */
    static isWire(value: unknown): value is WireRecordSet {
        return isWireRecordSet(value)
    }

    /**
     * Создаёт коллекцию из plain-массива.
     *
     * Удобная замена `new RecordSet({ rawData })`: строит wire и auto-schema.
     * Если передан `record`, в wire появится `_record`, и клиент/сервер
     * восстановят класс записи.
     *
     * @param rawData plain-строки (объекты/`Record`/wire-записи).
     * @param options опции конструктора без `wire`/`rawData`.
     * @returns live-коллекция.
     */
    static fromArray<R extends object = AnyRecord>(
        rawData: unknown[],
        options: Omit<RecordSetOptions<R>, 'wire' | 'rawData'> = {},
    ): RecordSet<R> {
        const Ctor = this as unknown as RecordSetConstructor<R>
        return new Ctor({ ...options, rawData })
    }

    /**
     * Восстанавливает live-коллекцию из wire.
     *
     * Класс записей берётся из `options.record`, затем из реестра по
     * `_record`, иначе используется базовый `Record`.
     *
     * @param wire wire-коллекция.
     * @param options ключ и явный класс записи.
     * @returns live-коллекция.
     */
    static fromWire<R extends object = AnyRecord>(
        wire: WireRecordSet,
        options: RecordSetFromWireOptions<R> = {},
    ): RecordSet<R> {
        return new RecordSet<R>({
            wire,
            keyProperty: options.keyProperty,
            record: options.record,
        })
    }

    /**
     * Восстанавливает live-коллекцию по `_record`.
     *
     * @param wire wire-коллекция.
     * @returns коллекция или `undefined`, если класс не зарегистрирован.
     */
    static resolveFromWire(wire: WireRecordSet): RecordSet<AnyRecord> | undefined {
        if (!wire._record) return undefined
        const record = getEntityType(wire._record)
        if (!record) return undefined
        return new RecordSet<AnyRecord>({ wire, record: record as RecordConstructor<AnyRecord> })
    }

    /**
     * Plain-строки (алиас `getItems`).
     *
     * @returns массив plain-объектов.
     */
    get items(): T[] {
        return this.getItems()
    }

    /**
     * Количество записей на сервере.
     *
     * @returns `meta.total` или число загруженных строк.
     */
    get total(): number {
        return this.getCount()
    }

    /**
     * Метаданные ответа.
     *
     * @returns объект `meta`.
     */
    get meta(): ResponseMeta {
        return this.getMetaData()
    }
}

markBrand(RecordSet.prototype, RECORD_SET_BRAND)

registerWireType('recordset', (wire) => RecordSet.fromWire(wire as unknown as WireRecordSet))
