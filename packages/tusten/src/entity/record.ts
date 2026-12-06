/**
 * `Record` — live-запись поверх wire-данных.
 *
 * Колонки wire (`d`) и схема (`s`) хранятся по ссылке и обновляются in-place,
 * поэтому `toJSON()` отдаёт wire за O(1), а `getRawData()` материализует
 * plain-объект через `Field`.
 *
 * @module entity/record
 */

import { TustenError } from '../core/errors'
import { Base } from './base'
import { markBrand, RECORD_BRAND } from './brand'
import { createField, createFieldForValue } from './field'
import type { Field } from './field'
import { getEntityType, registerEntityType, registerWireType } from './registry'
import {
    isObjectValue,
    isWireRecord,
    type AnyRecord,
    type FieldSchema,
    type RecordState,
    type WireRecord,
} from './wire'

/**
 * Описание instance/computed-свойства.
 *
 * - `get` — вычисляемое или instance-значение;
 * - `set` — если вернул значение, оно пишется в wire; иначе значение
 *   считается instance-only;
 * - `def` — default (значение или чистая функция от `this`).
 */
export interface Property<T extends object = AnyRecord, V = unknown> {
    /** Чтение значения. */
    get?: (this: T, value?: V) => V
    /** Запись значения. */
    set?: (this: T, value: V) => V | void
    /** Значение по умолчанию. */
    def?: V | ((this: T) => V)
}

/** Опции конструктора `Record`. */
export interface RecordOptions<T extends object = AnyRecord> {
    /** Готовый wire (используется как есть, без клонирования). */
    wire?: WireRecord
    /** Plain-данные: из них строится wire и auto-schema. */
    rawData?: T
    /** Явная схема полей (порядок сохраняется). */
    fields?: Field[]
    /** Ключевое поле. Если не задано — `_keyProperty` → `id` → `Id`. */
    keyProperty?: string
    /** Запись ещё не сохранялась. */
    isNew?: boolean
    /** Запись помечена удалённой. */
    isDeleted?: boolean
    /** Имена полей только для чтения (их `set` игнорируется). */
    readonly?: string[]
}

/** Конструктор класса записи. */
export interface RecordConstructor<T extends object = AnyRecord> {
    /** Создаёт запись. */
    new (options?: RecordOptions<T>): Record<T>
    /** Имя сущности для wire-поля `_entity`. */
    readonly entityName?: string
}

/** Опции `Record.fromWire`. */
export interface RecordFromWireOptions<T extends object = AnyRecord> {
    /** Ключевое поле. */
    keyProperty?: string
    /** Явный класс записи (приоритетнее `_entity`). */
    record?: RecordConstructor<T>
}

/**
 * Клонирует значение wire (массивы/plain-объекты/`Date`).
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
 * Создаёт независимую копию wire-записи.
 *
 * @param wire исходный wire.
 * @returns копия для `resetChanges`.
 */
function cloneWire(wire: WireRecord): WireRecord {
    const copy: WireRecord = {
        _type: 'record',
        d: wire.d.map(cloneWireValue),
        s: wire.s.map((schema) => ({ ...schema })),
        f: wire.f ?? 0,
        n: wire.n ?? false,
        del: wire.del ?? false,
    }
    if (wire._entity !== undefined) copy._entity = wire._entity
    if (wire.i) copy.i = cloneWireValue(wire.i) as AnyRecord
    return copy
}

/**
 * Запись с wire-хранилищем.
 *
 * @example
 * ```ts
 * const user = new Record({ rawData: { id: 1, name: 'John' }, isNew: true })
 * user.set('name', 'Jane')
 * user.getChanges() // { name: 'Jane' }
 * user.toJSON()     // wire { _type: 'record', d: [...], s: [...] }
 * ```
 *
 * @template T форма plain-данных записи.
 */
export class Record<T extends object = AnyRecord> extends Base<WireRecord> {
    /** Имя сущности для wire-поля `_entity`. */
    static entityName?: string

    /** Wire-хранилище (JSON-safe). */
    protected _$rawData!: WireRecord

    /** Поля в порядке wire-схемы. */
    protected _fields: Field[] = []

    /** Имя поля → индекс в `d`/`s`. */
    protected _index: { [name: string]: number } = {}

    /** Изменённые wire-поля. */
    protected _changedFields: Set<string> = new Set()

    /** Wire на момент последнего `acceptChanges`/создания. */
    protected _acceptedWire!: WireRecord

    /** Ключевое поле из опций. */
    protected _keyPropertyOption?: string

    /** `_keyProperty` подкласса (лениво). */
    protected _keyProperty?: string

    /** Computed/instance-свойства подкласса (лениво). */
    protected _properties?: object

    /** Имена readonly-полей. */
    private _readonlyNames: Set<string> = new Set()

    /** Instance-state (wire-поле `i`). */
    private _instanceState: AnyRecord | null = null

    /** Флаг «новая запись». */
    private _isNewFlag: boolean = false

    /** Флаг «удалена». */
    private _isDeletedFlag: boolean = false

    /**
     * @param options wire, plain-данные или пустая запись.
     * @throws {TustenError} если передан некорректный wire.
     */
    constructor(options: RecordOptions<T> = {}) {
        super()
        this._keyPropertyOption = options.keyProperty
        this._readonlyNames = new Set(options.readonly ?? [])

        if (options.wire) {
            this._initFromWire(options.wire, options)
        } else if (options.rawData) {
            this._initFromRawData(options.rawData, options)
        } else {
            this._initEmpty(options)
        }

        this._acceptedWire = cloneWire(this._$rawData)
    }

    /**
     * Инициализация из wire.
     *
     * @param wire wire-запись (используется по ссылке).
     * @param options опции конструктора.
     */
    private _initFromWire(wire: WireRecord, options: RecordOptions<T>): void {
        if (!isWireRecord(wire)) {
            throw new TustenError("Record: ожидался wire-объект { _type: 'record', d, s }")
        }

        this._$rawData = wire
        this._$rawData.f = wire.f === 1 ? 1 : 0
        this._$rawData.n = wire.n === true
        this._$rawData.del = wire.del === true
        this._isNewFlag = this._$rawData.n === true || options.isNew === true
        this._isDeletedFlag = this._$rawData.del === true || options.isDeleted === true
        this._instanceState = wire.i ?? null

        const entityName = this._entityName()
        if (entityName && this._$rawData._entity === undefined) this._$rawData._entity = entityName

        this._rebuildFields()
        if (options.isNew === true) this._$rawData.n = true
        if (options.isDeleted === true) this._$rawData.del = true
    }

    /**
     * Инициализация из plain-данных (auto-schema).
     *
     * @param rawData plain-объект.
     * @param options опции конструктора.
     */
    private _initFromRawData(rawData: T, options: RecordOptions<T>): void {
        const raw = rawData as AnyRecord
        const fields: Field[] = []
        const values: unknown[] = []
        const used = new Set<string>()

        for (const field of options.fields ?? []) {
            const name = field.getName()
            used.add(name)
            fields.push(field)
            values.push(field.serialize(Object.prototype.hasOwnProperty.call(raw, name) ? raw[name] : undefined))
        }

        for (const name of Object.keys(raw)) {
            if (used.has(name)) continue
            const value = raw[name]
            const field = createFieldForValue(name, value, { readonly: this._readonlyNames.has(name) })
            fields.push(field)
            values.push(field.serialize(value))
        }

        this._$rawData = {
            _type: 'record',
            d: values,
            s: fields.map((field) => field.toSchema()),
            f: 0,
            n: options.isNew === true,
            del: options.isDeleted === true,
        }
        const entityName = this._entityName()
        if (entityName) this._$rawData._entity = entityName

        this._isNewFlag = options.isNew === true
        this._isDeletedFlag = options.isDeleted === true
        this._instanceState = null
        this._rebuildFields()
    }

    /**
     * Инициализация пустой записи.
     *
     * @param options опции конструктора.
     */
    private _initEmpty(options: RecordOptions<T>): void {
        const fields = options.fields ?? []
        this._$rawData = {
            _type: 'record',
            d: fields.map((field) => field.serialize(undefined)),
            s: fields.map((field) => field.toSchema()),
            f: 0,
            n: options.isNew === true,
            del: options.isDeleted === true,
        }
        const entityName = this._entityName()
        if (entityName) this._$rawData._entity = entityName

        this._isNewFlag = options.isNew === true
        this._isDeletedFlag = options.isDeleted === true
        this._instanceState = null
        this._rebuildFields()
    }

    /**
     * Пересобирает `_fields`/`_index`/`_changedFields` из wire.
     */
    private _rebuildFields(): void {
        this._fields = this._$rawData.s.map((schema: FieldSchema) => createField(schema))
        this._index = {}
        for (let i = 0; i < this._fields.length; i += 1) {
            this._index[this._fields[i].getName()] = i
        }

        this._changedFields = new Set()
        if (this._$rawData.f === 1) {
            for (const field of this._fields) this._changedFields.add(field.getName())
        }
        this._instanceState = this._$rawData.i ?? null
    }

    /**
     * `entityName` фактического класса.
     *
     * @returns имя сущности или `undefined`.
     */
    private _entityName(): string | undefined {
        return (this.constructor as { entityName?: string }).entityName
    }

    /**
     * Читает значение: computed → instance → default → wire.
     *
     * @param name имя поля.
     * @returns значение.
     */
    private _readValue(name: string): unknown {
        // Изменённое поле уже лежит в wire in-place — оно авторитетнее
        // computed-свойства с тем же именем (порядок из data-слоя v4).
        if (this._changedFields.has(name)) {
            const changedIndex = this._index[name]
            if (changedIndex !== undefined) {
                return this._fields[changedIndex].deserialize(this._$rawData.d[changedIndex])
            }
        }

        const property = this._getProperty(name)
        if (property?.get) {
            return (property.get as unknown as (this: Record<T>) => unknown).call(this)
        }

        if (this._instanceState && Object.prototype.hasOwnProperty.call(this._instanceState, name)) {
            return this._instanceState[name]
        }

        if (property && property.def !== undefined) return this._resolveDefault(property)

        const index = this._index[name]
        if (index === undefined) return undefined
        return this._fields[index].deserialize(this._$rawData.d[index])
    }

    /**
     * Разрешает `def` (значение или фабрика).
     *
     * @param property описание свойства.
     * @returns значение по умолчанию.
     */
    private _resolveDefault(property: Property): unknown {
        const def = property.def
        return typeof def === 'function' ? (def as (this: Record<T>) => unknown).call(this) : def
    }

    /**
     * Достаёт описание свойства из `_properties` подкласса.
     *
     * @param name имя свойства.
     * @returns `Property` или `undefined`.
     */
    private _getProperty(name: string): Property | undefined {
        const properties = this._properties as { [key: string]: Property } | undefined
        if (!properties) return undefined
        if (!Object.prototype.hasOwnProperty.call(properties, name)) return undefined
        return properties[name]
    }

    /**
     * Добавляет поле в wire-схему (auto-schema).
     *
     * @param name имя поля.
     * @param value runtime-значение.
     * @returns индекс поля.
     */
    private _ensureField(name: string, value: unknown): number {
        const existing = this._index[name]
        if (existing !== undefined) return existing

        const field = createFieldForValue(name, value, { readonly: this._readonlyNames.has(name) })
        const index = this._fields.length
        this._fields.push(field)
        this._$rawData.s.push(field.toSchema())
        this._$rawData.d.push(field.serialize(value))
        this._index[name] = index
        return index
    }

    /**
     * Пишет значение в wire и уведомляет подписчиков.
     *
     * @param name имя поля.
     * @param value runtime-значение.
     * @returns `true`, если значение изменилось.
     */
    private _writeField(name: string, value: unknown): boolean {
        const existing = this._index[name]
        if (existing !== undefined) {
            const field = this._fields[existing]
            if (field.isReadonly() || this._readonlyNames.has(name)) return false

            const next = field.serialize(value)
            if (Object.is(this._$rawData.d[existing], next)) return false
            this._$rawData.d[existing] = next
        } else {
            if (this._readonlyNames.has(name)) return false
            this._ensureField(name, value)
        }

        this._changedFields.add(name)
        this._$rawData.f = 1
        this._notify()
        return true
    }

    /**
     * Применяет instance-state и синхронизирует wire-поле `i`.
     *
     * @param state объект instance-состояния или `null`.
     */
    private _applyInstanceState(state: AnyRecord | null): void {
        if (!state || Object.keys(state).length === 0) {
            this._instanceState = null
            delete this._$rawData.i
        } else {
            this._instanceState = state
            this._$rawData.i = state
        }
        this._notify()
    }

    /**
     * Устанавливает одно instance-only значение.
     *
     * @param name имя свойства.
     * @param value значение.
     */
    private _setInstanceValue(name: string, value: unknown): void {
        this._applyInstanceState({ ...(this._instanceState ?? {}), [name]: value })
    }

    /**
     * Записывает одно поле (с учётом computed-свойств).
     *
     * @param name имя поля.
     * @param value значение.
     */
    private _setOne(name: string, value: unknown): void {
        const property = this._getProperty(name)
        if (property?.set) {
            const result = (property.set as unknown as (this: Record<T>, value: unknown) => unknown).call(this, value)
            if (result !== undefined) {
                this._writeField(name, result)
            } else if (!property.get) {
                this._setInstanceValue(name, value)
            }
            return
        }

        this._writeField(name, value)
    }

    /**
     * Читает поле.
     *
     * @param name имя поля.
     * @returns значение.
     */
    get<K extends keyof T & string>(name: K): T[K] {
        return this._readValue(name) as T[K]
    }

    /**
     * Пишет поле или набор полей.
     *
     * @param name имя поля.
     * @param value значение.
     */
    set<K extends keyof T & string>(name: K, value: T[K]): void
    /**
     * Пишет набор полей.
     *
     * @param patch частичный объект.
     */
    set(patch: Partial<T>): void
    set(nameOrPatch: string | Partial<T>, value?: unknown): void {
        if (typeof nameOrPatch === 'string') {
            this._setOne(nameOrPatch, value)
            return
        }
        if (typeof nameOrPatch !== 'object' || nameOrPatch === null) return
        for (const [name, patchValue] of Object.entries(nameOrPatch)) this._setOne(name, patchValue)
    }

    /**
     * Есть ли поле/свойство.
     *
     * @param name имя.
     * @returns `true`, если поле есть в wire, `_properties` или instance-state.
     */
    has(name: string): boolean {
        if (this._index[name] !== undefined) return true
        if (this._getProperty(name)) return true
        if (this._instanceState && Object.prototype.hasOwnProperty.call(this._instanceState, name)) return true
        return false
    }

    /**
     * Материализует plain-объект из wire.
     *
     * @returns plain-данные (без instance-only полей).
     */
    getRawData(): T {
        const result: AnyRecord = {}
        for (let i = 0; i < this._fields.length; i += 1) {
            result[this._fields[i].getName()] = this._fields[i].deserialize(this._$rawData.d[i])
        }
        return result as T
    }

    /**
     * Значение ключевого поля.
     *
     * @returns значение ключа или `undefined`, если ключ не задан.
     */
    getKey(): T[keyof T] {
        const name = this.getKeyProperty()
        if (!name) return undefined as T[keyof T]
        return this._readValue(name) as T[keyof T]
    }

    /**
     * Имя ключевого поля.
     *
     * Порядок: опция конструктора → `_keyProperty` подкласса → `id` → `Id` → `''`.
     *
     * @returns имя ключа.
     */
    getKeyProperty(): string {
        const explicit = this._keyPropertyOption ?? this._keyProperty
        if (explicit) return explicit
        if (this._index.id !== undefined) return 'id'
        if (this._index.Id !== undefined) return 'Id'
        return ''
    }

    /**
     * Итерирует поля записи.
     *
     * @param cb колбэк `(value, name)`.
     */
    each(cb: (value: unknown, name: string) => void): void {
        for (let i = 0; i < this._fields.length; i += 1) {
            const field = this._fields[i]
            cb(field.deserialize(this._$rawData.d[i]), field.getName())
        }
    }

    /**
     * Имена полей в порядке wire-схемы.
     *
     * @returns массив имён.
     */
    getEnumerator(): string[] {
        return this._fields.map((field) => field.getName())
    }

    /**
     * Схема полей.
     *
     * @returns копия массива `Field`.
     */
    getModels(): Field[] {
        return [...this._fields]
    }

    /**
     * Computed/instance-свойства класса.
     *
     * @returns объект свойств или `null`.
     */
    getProperties(): { [name: string]: Property } | null {
        return (this._properties as { [name: string]: Property } | undefined) ?? null
    }

    /**
     * Значение по умолчанию.
     *
     * @param name имя поля.
     * @returns `def` свойства, default поля или `undefined`.
     */
    getDefault(name: string): unknown {
        const property = this._getProperty(name)
        if (property && property.def !== undefined) return this._resolveDefault(property)

        const index = this._index[name]
        if (index !== undefined) return this._fields[index].getDefaultValue()
        return undefined
    }

    /**
     * Несохранённые изменения.
     *
     * Для новой записи возвращает все поля: они все «новые».
     *
     * @returns частичный plain-объект.
     */
    getChanges(): Partial<T> {
        if (this._isNewFlag) return this.getRawData()

        const result: AnyRecord = {}
        for (const name of this._changedFields) {
            const index = this._index[name]
            if (index !== undefined) result[name] = this._fields[index].deserialize(this._$rawData.d[index])
        }
        return result as Partial<T>
    }

    /**
     * Есть ли изменения (включая new/deleted).
     *
     * @returns `true`, если запись изменена.
     */
    isChanged(): boolean {
        return this._changedFields.size > 0 || this._isNewFlag || this._isDeletedFlag
    }

    /**
     * Новая ли запись.
     *
     * @returns `true` до первого `acceptChanges`.
     */
    isNew(): boolean {
        return this._isNewFlag
    }

    /**
     * Удалена ли запись.
     *
     * @returns `true` после `delete()`.
     */
    isDeleted(): boolean {
        return this._isDeletedFlag
    }

    /**
     * Состояние записи.
     *
     * @returns `deleted` → `new` → `changed` → `clean`.
     */
    getState(): RecordState {
        if (this._isDeletedFlag) return 'deleted'
        if (this._isNewFlag) return 'new'
        if (this._changedFields.size > 0) return 'changed'
        return 'clean'
    }

    /** Помечает запись удалённой. */
    delete(): void {
        if (this._isDeletedFlag) return
        this._isDeletedFlag = true
        this._$rawData.del = true
        this._notify()
    }

    /** Снимает пометку удаления. */
    undelete(): void {
        if (!this._isDeletedFlag) return
        this._isDeletedFlag = false
        this._$rawData.del = false
        this._notify()
    }

    /**
     * Фиксирует изменения: снимает `f`/`n`/`del`, обновляет snapshot.
     */
    acceptChanges(): void {
        this._changedFields.clear()
        this._$rawData.f = 0
        this._$rawData.n = false
        this._$rawData.del = false
        this._isNewFlag = false
        this._isDeletedFlag = false
        this._acceptedWire = cloneWire(this._$rawData)
        this._notify()
    }

    /**
     * Откатывает изменения к последнему `acceptChanges`/созданию.
     */
    resetChanges(): void {
        const wire = this._acceptedWire
        // Массивы меняем in-place: запись может делить `d`/`s` с `RecordSet`
        // (wire-ссылка на строку и общую схему), и замена массивов оторвала бы её.
        this._$rawData.d.length = 0
        for (const value of wire.d) this._$rawData.d.push(cloneWireValue(value))
        this._$rawData.s.length = 0
        for (const schema of wire.s) this._$rawData.s.push({ ...schema })
        this._$rawData.f = wire.f ?? 0
        this._$rawData.n = wire.n ?? false
        this._$rawData.del = wire.del ?? false
        if (wire._entity !== undefined) this._$rawData._entity = wire._entity
        if (wire.i) this._$rawData.i = cloneWireValue(wire.i) as AnyRecord
        else delete this._$rawData.i

        this._isNewFlag = this._$rawData.n === true
        this._isDeletedFlag = this._$rawData.del === true
        this._rebuildFields()
        this._notify()
    }

    /**
     * Wire-представление (O(1), без копирования).
     *
     * @returns wire.
     */
    toJSON(): WireRecord {
        return this._$rawData
    }

    /**
     * Wire-представление (алиас `toJSON`).
     *
     * @returns wire.
     */
    toWire(): WireRecord {
        return this._$rawData
    }

    /**
     * Instance-state записи.
     *
     * @returns объект или `null`.
     */
    getInstanceState(): AnyRecord | null {
        return this._instanceState
    }

    /**
     * Заменяет instance-state (и wire-поле `i`).
     *
     * @param state объект instance-состояния.
     */
    _setInstanceState(state: AnyRecord): void {
        this._applyInstanceState(state)
    }

    /**
     * Проверяет wire-запись.
     *
     * @param value проверяемое значение.
     * @returns `true`, если это wire-запись.
     */
    static isWire(value: unknown): value is WireRecord {
        return isWireRecord(value)
    }

    /**
     * Создаёт запись из plain-объекта.
     *
     * Удобная замена `new Record({ rawData })`: строит wire и auto-schema, а
     * при вызове на подклассе (`User.fromObject(...)`) проставляет `_entity`.
     *
     * @param rawData plain-данные записи.
     * @param options опции конструктора без `wire`/`rawData`.
     * @returns live-запись.
     */
    static fromObject<R extends object = AnyRecord>(
        rawData: R,
        options: Omit<RecordOptions<R>, 'wire' | 'rawData'> = {},
    ): Record<R> {
        const Ctor = this as unknown as RecordConstructor<R>
        return new Ctor({ ...options, rawData })
    }

    /**
     * Восстанавливает live-запись из wire.
     *
     * Класс берётся из `options.record`, затем из реестра по `_entity`, иначе
     * используется базовый `Record`.
     *
     * @param wire wire-запись.
     * @param options ключ и явный класс.
     * @returns live-запись.
     */
    static fromWire<R extends object = AnyRecord>(wire: WireRecord, options: RecordFromWireOptions<R> = {}): Record<R> {
        const Resolved = (options.record ??
            (wire._entity ? getEntityType(wire._entity) : undefined) ??
            (Record as unknown as RecordConstructor<R>)) as RecordConstructor<R>

        return new Resolved({ wire, keyProperty: options.keyProperty })
    }

    /**
     * Восстанавливает live-запись по `_entity`.
     *
     * @param wire wire-запись.
     * @returns запись или `undefined`, если класс не зарегистрирован.
     */
    static resolveFromWire(wire: WireRecord): Record<AnyRecord> | undefined {
        if (!wire._entity) return undefined
        const Resolved = getEntityType(wire._entity)
        if (!Resolved) return undefined
        return new Resolved({ wire })
    }
}

markBrand(Record.prototype, RECORD_BRAND)

registerWireType('record', (wire) => Record.fromWire(wire as unknown as WireRecord))

/**
 * Регистрирует класс записи в реестре `entityName`.
 *
 * @param ctor класс с `static entityName`.
 * @returns тот же класс (для цепочек).
 * @throws {TustenError} если не задан `entityName`.
 */
export function defineRecord<R extends object>(ctor: RecordConstructor<R>): RecordConstructor<R> {
    const name = ctor.entityName
    if (!name) {
        throw new TustenError('defineRecord: у класса не задан static entityName')
    }
    registerEntityType(name, ctor as unknown as RecordConstructor)
    return ctor
}

/**
 * Алиас `defineRecord`.
 *
 * @param ctor класс записи.
 * @returns тот же класс.
 */
export function registerRecord<R extends object>(ctor: RecordConstructor<R>): RecordConstructor<R> {
    return defineRecord(ctor)
}
