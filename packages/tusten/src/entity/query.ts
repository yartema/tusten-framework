/**
 * `Query` — описание выборки данных.
 *
 * `Query` — live-сущность data-слоя: она собирает фильтр, сортировку и
 * пагинацию, а затем либо отдаёт `toParams()` источнику (`Memory`/`Service`),
 * либо сериализуется в JSON-RPC через `_type: 'query'`.
 *
 * @module entity/query
 */

import { TustenError } from '../core/errors'
import { markBrand, QUERY_BRAND } from './brand'
import type { Record } from './record'
import { registerWireType } from './registry'
import { isObjectValue, type AnyRecord } from './wire'

/** Один элемент сортировки. */
export interface QueryOrderBy {
    /** Имя поля. */
    field: string
    /** По убыванию. */
    desc: boolean
    /** `true` — `null`/`undefined` в конце, `false` — в начале. */
    nullPolicy?: boolean
}

/** Одно условие фильтра. */
export interface QueryCondition {
    /** Имя поля. */
    field: string
    /** Оператор (`eq`, `ne`, `gt`, `like`, ...). */
    op: string
    /** Сравниваемое значение. */
    value: unknown
}

/** Элемент сортировки в формате списочного метода БЛ. */
export interface QuerySorting {
    /** Имя поля (`n` — selector). */
    n: string
    /** По убыванию (`o` — order). */
    o: boolean
    /** `null`/`undefined` в конце (`true`) или в начале (`false`). */
    l: boolean
}

/** Навигация в формате списочного метода БЛ. */
export interface QueryNavigation {
    /** Смещение. */
    Offset: number
    /** Максимум записей. */
    Limit?: number
    /** Есть ли ещё данные. */
    HasMore?: boolean
}

/**
 * Параметры списочного метода БЛ.
 *
 * Форма совпадает с аргументами `query()` у `Types/source/SbisService`:
 * `Filter`, `Sorting`, `Navigation`, `AdditionalFields`.
 */
export interface QueryListParams {
    /** Фильтр: `field → значение`, массив (OR) или `{ op: value }`. */
    Filter: AnyRecord
    /** Сортировка. */
    Sorting: QuerySorting[]
    /** Пагинация или `null`, если `limit`/`offset` не заданы. */
    Navigation: QueryNavigation | null
    /** Дополнительные поля из `select()`. */
    AdditionalFields: unknown[] | AnyRecord
}

/**
 * Параметры запроса в транспортном виде.
 *
 * `filter` — `undefined`, одно условие/объект/функция или массив условий
 * (несколько условий объединяются через `AND`).
 */
export interface QueryParams {
    /** Фильтр выборки. */
    filter?: unknown
    /** Сортировка (всегда массив). */
    orderBy: QueryOrderBy[]
    /** Максимум записей. */
    limit?: number
    /** Смещение (всегда число). */
    offset: number
    /** Выбираемые дополнительные поля. */
    select?: AnyRecord
    /** Дополнительные метаданные запроса. */
    meta: AnyRecord
}

/** Wire-представление `Query` для state и JSON-RPC. */
export interface SerializedQuery extends QueryParams {
    /** Маркер типа. */
    _type: 'query'
}

/**
 * Клонирует значение фильтра.
 *
 * Функции-предикаты передаются по ссылке: их нельзя клонировать, а
 * сериализация функций — ответственность кодекa (`defineFunction`).
 *
 * @param value значение.
 * @returns независимая копия для plain-структур.
 */
function cloneFilterValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(cloneFilterValue)
    if (value instanceof Date) return new Date(value.getTime())
    if (isPlainObject(value)) {
        const copy: AnyRecord = {}
        for (const [key, nested] of Object.entries(value)) copy[key] = cloneFilterValue(nested)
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
 * Проверяет, что значение — wire-представление `Query`.
 *
 * @param value проверяемое значение.
 * @returns `true` для `{ _type: 'query', ... }`.
 */
export function isWireQuery(value: unknown): value is SerializedQuery {
    return isObjectValue(value) && value._type === 'query'
}

/**
 * Описание выборки.
 *
 * @example
 * ```ts
 * const query = new Query()
 *     .eq('role', 'admin')
 *     .like('lastName', '%Sm%')
 *     .orderBy('lastName', true)
 *     .limit(20)
 *
 * query.toParams() // { filter: [...], orderBy: [...], limit: 20, offset: 0, meta: {} }
 * query.toListParams() // { Filter, Sorting, Navigation, AdditionalFields }
 * ```
 */
export class Query {
    /** Условия фильтра (объединяются через `AND`). */
    private _filters: unknown[] = []

    /** Сортировка. */
    private _orderBy: QueryOrderBy[] = []

    /** Максимум записей. */
    private _limit?: number

    /** Смещение. */
    private _offset: number = 0

    /** Дополнительные поля списочного метода. */
    private _select?: AnyRecord

    /** Метаданные запроса. */
    private _meta: AnyRecord = {}

    /**
     * Добавляет условие `field <op> value`.
     *
     * @param field имя поля.
     * @param op оператор.
     * @param value значение.
     * @returns `this` для цепочки.
     * @throws {TustenError} если имя поля пустое.
     */
    private _addCondition(field: string, op: string, value: unknown): this {
        if (typeof field !== 'string' || field === '') {
            throw new TustenError(`Query.${op}: не задано имя поля`)
        }
        this._filters.push({ field, op, value } satisfies QueryCondition)
        return this
    }

    /**
     * Текущее значение `filter`.
     *
     * @returns `undefined`, одно выражение или массив выражений.
     */
    private _filterValue(): unknown {
        if (this._filters.length === 0) return undefined
        if (this._filters.length === 1) return cloneFilterValue(this._filters[0])
        return this._filters.map(cloneFilterValue)
    }

    /**
     * Условие равенства.
     *
     * @param field имя поля.
     * @param value значение.
     * @returns `this`.
     */
    eq(field: string, value: unknown): this {
        return this._addCondition(field, 'eq', value)
    }

    /**
     * Условие неравенства.
     *
     * @param field имя поля.
     * @param value значение.
     * @returns `this`.
     */
    ne(field: string, value: unknown): this {
        return this._addCondition(field, 'ne', value)
    }

    /**
     * Условие «больше».
     *
     * @param field имя поля.
     * @param value значение.
     * @returns `this`.
     */
    gt(field: string, value: unknown): this {
        return this._addCondition(field, 'gt', value)
    }

    /**
     * Условие «больше или равно».
     *
     * @param field имя поля.
     * @param value значение.
     * @returns `this`.
     */
    gte(field: string, value: unknown): this {
        return this._addCondition(field, 'gte', value)
    }

    /**
     * Условие «меньше».
     *
     * @param field имя поля.
     * @param value значение.
     * @returns `this`.
     */
    lt(field: string, value: unknown): this {
        return this._addCondition(field, 'lt', value)
    }

    /**
     * Условие «меньше или равно».
     *
     * @param field имя поля.
     * @param value значение.
     * @returns `this`.
     */
    lte(field: string, value: unknown): this {
        return this._addCondition(field, 'lte', value)
    }

    /**
     * Условие «входит в список».
     *
     * @param field имя поля.
     * @param values допустимые значения.
     * @returns `this`.
     * @throws {TustenError} если `values` — не массив.
     */
    in(field: string, values: unknown[]): this {
        if (!Array.isArray(values)) {
            throw new TustenError('Query.in: values должен быть массивом')
        }
        return this._addCondition(field, 'in', [...values])
    }

    /**
     * Условие «похоже на шаблон».
     *
     * @param field имя поля.
     * @param pattern шаблон (`%Sm%`).
     * @returns `this`.
     */
    like(field: string, pattern: string): this {
        return this._addCondition(field, 'like', pattern)
    }

    /**
     * Добавляет произвольное условие.
     *
     * - `{ field, op, value }` — одно условие;
     * - plain-объект — набор условий `eq` по ключам;
     * - функция — предикат (только `Memory`/зарегистрированная функция);
     * - массив — каждое выражение добавляется отдельно.
     *
     * @param expression выражение фильтра.
     * @returns `this`.
     * @throws {TustenError} если выражение не поддерживается.
     */
    where(
        expression:
            | QueryCondition
            | AnyRecord
            | ((record: Record) => boolean)
            | Array<QueryCondition | AnyRecord | ((record: Record) => boolean)>,
    ): this {
        if (typeof expression === 'function') {
            this._filters.push(expression)
            return this
        }

        if (Array.isArray(expression)) {
            for (const item of expression) this.where(item)
            return this
        }

        if (isObjectValue(expression)) {
            const field = expression.field
            const op = expression.op
            if (typeof field === 'string' && typeof op === 'string') {
                return this._addCondition(field, op, expression.value)
            }
            for (const [name, value] of Object.entries(expression)) {
                this._addCondition(name, 'eq', value)
            }
            return this
        }

        throw new TustenError('Query.where: ожидалось условие, plain-объект или функция')
    }

    /**
     * Текущий фильтр.
     *
     * @returns `undefined`, условие или массив условий.
     */
    getWhere(): unknown {
        return this._filterValue()
    }

    /**
     * Задаёт дополнительные поля списочного метода.
     *
     * Допустимы строка (`'id, name'`), массив имён и объект
     * (`{ name: 'Имя' }`). В `AdditionalFields` уходят значения объекта.
     *
     * @param expression список полей.
     * @returns `this`.
     * @throws {TustenError} если выражение не поддерживается.
     */
    select(expression: string | string[] | AnyRecord): this {
        if (typeof expression === 'string') {
            const fields = expression.split(/[ ,]+/).filter(Boolean)
            const map: AnyRecord = {}
            for (const field of fields) map[field] = field
            this._select = map
            return this
        }

        if (Array.isArray(expression)) {
            const map: AnyRecord = {}
            for (const field of expression) {
                if (typeof field !== 'string' || field === '') {
                    throw new TustenError('Query.select: элементы массива должны быть непустыми строками')
                }
                map[field] = field
            }
            this._select = map
            return this
        }

        if (isObjectValue(expression)) {
            this._select = { ...expression }
            return this
        }

        throw new TustenError('Query.select: ожидалась строка, массив строк или объект')
    }

    /**
     * Дополнительные поля.
     *
     * @returns копия объекта `field → поле` или пустой объект.
     */
    getSelect(): AnyRecord {
        return { ...(this._select ?? {}) }
    }

    /**
     * Добавляет сортировку.
     *
     * @param selector имя поля.
     * @param desc по убыванию (по умолчанию `false`).
     * @param nullPolicy положение `null`/`undefined`.
     * @returns `this`.
     * @throws {TustenError} если имя поля пустое.
     */
    orderBy(selector: string, desc?: boolean, nullPolicy?: boolean): this {
        if (typeof selector !== 'string' || selector === '') {
            throw new TustenError('Query.orderBy: не задано имя поля')
        }
        const item: QueryOrderBy = { field: selector, desc: desc === true }
        if (nullPolicy !== undefined) item.nullPolicy = nullPolicy
        this._orderBy.push(item)
        return this
    }

    /**
     * Сортировка.
     *
     * @returns копия массива сортировки.
     */
    getOrderBy(): QueryOrderBy[] {
        return this._orderBy.map((item) => ({ ...item }))
    }

    /**
     * Ограничивает число записей.
     *
     * @param count максимум записей (неотрицательное целое).
     * @returns `this`.
     * @throws {TustenError} если `count` не целое или отрицательное.
     */
    limit(count: number): this {
        if (!Number.isInteger(count) || count < 0) {
            throw new TustenError('Query.limit: count должен быть неотрицательным целым')
        }
        this._limit = count
        return this
    }

    /**
     * Текущий лимит.
     *
     * @returns лимит или `undefined`.
     */
    getLimit(): number | undefined {
        return this._limit
    }

    /**
     * Задаёт смещение.
     *
     * @param start неотрицательное целое.
     * @returns `this`.
     * @throws {TustenError} если `start` не целое или отрицательное.
     */
    offset(start: number): this {
        if (!Number.isInteger(start) || start < 0) {
            throw new TustenError('Query.offset: start должен быть неотрицательным целым')
        }
        this._offset = start
        return this
    }

    /**
     * Текущее смещение.
     *
     * @returns смещение (по умолчанию `0`).
     */
    getOffset(): number {
        return this._offset
    }

    /**
     * Дополняет метаданные запроса.
     *
     * @param data метаданные.
     * @returns `this`.
     * @throws {TustenError} если `data` — не объект.
     */
    meta(data: AnyRecord): this {
        if (!isObjectValue(data)) {
            throw new TustenError('Query.meta: ожидался объект')
        }
        Object.assign(this._meta, data)
        return this
    }

    /**
     * Метаданные запроса.
     *
     * @returns копия объекта метаданных.
     */
    getMeta(): AnyRecord {
        return { ...this._meta }
    }

    /**
     * Параметры списочного метода БЛ.
     *
     * @returns `{ Filter, Sorting, Navigation, AdditionalFields }`.
     * @throws {TustenError} если в фильтре осталась функция-предикат.
     */
    toListParams(): QueryListParams {
        return {
            Filter: this._filterObject(),
            Sorting: this._sortingList(),
            Navigation: this._navigationParams(),
            AdditionalFields: this._additionalFields(),
        }
    }

    /**
     * Приводит условия к plain-объекту `Filter`.
     *
     * `eq` → `Filter[field] = value`, `in` → массив (в saby массив означает
     * OR), остальные операторы — объект `{ op: value }`.
     *
     * @returns plain-фильтр.
     * @throws {TustenError} для функции-предиката.
     */
    private _filterObject(): AnyRecord {
        const filter: AnyRecord = {}

        const setValue = (field: string, value: unknown): void => {
            if (!(field in filter)) {
                filter[field] = cloneFilterValue(value)
                return
            }
            const previous = filter[field]
            filter[field] = Array.isArray(previous)
                ? [...previous, cloneFilterValue(value)]
                : [previous, cloneFilterValue(value)]
        }

        const addCondition = (field: string, op: string, value: unknown): void => {
            if (op === 'eq') {
                setValue(field, value)
                return
            }

            if (op === 'in') {
                filter[field] = Array.isArray(value) ? value.map(cloneFilterValue) : cloneFilterValue(value)
                return
            }

            const previous = filter[field]
            const nested = isPlainObject(previous) ? { ...previous } : {}
            nested[op] = cloneFilterValue(value)
            filter[field] = nested
        }

        for (const item of this._filters) {
            if (typeof item === 'function') {
                throw new TustenError(
                    'Query.toListParams: функцию-предикат нельзя отправить в БЛ; используйте Memory или queryMapper',
                )
            }

            if (isPlainObject(item) && typeof item.field === 'string' && typeof item.op === 'string') {
                addCondition(item.field, item.op, item.value)
                continue
            }

            if (isPlainObject(item)) {
                for (const [field, value] of Object.entries(item)) addCondition(field, 'eq', value)
                continue
            }

            throw new TustenError('Query.toListParams: неподдерживаемое выражение фильтра')
        }

        return filter
    }

    /**
     * Сортировка в формате `{ n, o, l }` (selector/order/nullPolicy).
     *
     * `nullPolicy` по умолчанию — `!order`, как в `Types/source/Query`.
     *
     * @returns список сортировки.
     */
    private _sortingList(): QuerySorting[] {
        return this._orderBy.map((item) => ({
            n: item.field,
            o: item.desc,
            l: item.nullPolicy === undefined ? !item.desc : item.nullPolicy,
        }))
    }

    /**
     * Навигация списочного метода.
     *
     * Если ни `limit`, ни `offset` не заданы — `null` (как в saby).
     *
     * @returns `{ Offset, Limit?, HasMore? }` или `null`.
     */
    private _navigationParams(): QueryNavigation | null {
        if (this._limit === undefined && this._offset === 0) return null

        const navigation: QueryNavigation = {
            Offset: this._offset,
            HasMore: this._meta.hasMore !== false,
        }
        if (this._limit !== undefined) navigation.Limit = this._limit
        return navigation
    }

    /**
     * Дополнительные поля из `select()`.
     *
     * @returns массив значений выбранных полей.
     */
    private _additionalFields(): unknown[] | AnyRecord {
        if (!this._select) return []
        return Object.values(this._select)
    }

    /**
     * Копия запроса.
     *
     * @returns независимая копия.
     */
    clone(): this {
        return Query.fromParams(this.toParams()) as this
    }

    /**
     * Сбрасывает запрос в исходное состояние.
     *
     * @returns `this`.
     */
    clear(): this {
        this._filters = []
        this._orderBy = []
        this._limit = undefined
        this._offset = 0
        this._select = undefined
        this._meta = {}
        return this
    }

    /**
     * Транспортные параметры.
     *
     * @returns `{ filter?, orderBy, limit?, offset, select?, meta }`.
     */
    toParams(): QueryParams {
        const params: QueryParams = {
            orderBy: this.getOrderBy(),
            offset: this._offset,
            meta: this.getMeta(),
        }
        const filter = this._filterValue()
        if (filter !== undefined) params.filter = filter
        if (this._limit !== undefined) params.limit = this._limit
        if (this._select !== undefined) params.select = this.getSelect()
        return params
    }

    /**
     * Восстанавливает запрос из транспортных параметров.
     *
     * @param params параметры.
     * @returns новый `Query`.
     * @throws {TustenError} если параметры некорректны.
     */
    static fromParams(params: QueryParams): Query {
        if (!isObjectValue(params)) {
            throw new TustenError('Query.fromParams: ожидался объект параметров')
        }

        const query = new Query()

        if (params.filter !== undefined) {
            // Массив filter — это набор условий; одиночное условие/функция
            // остаются одним выражением, чтобы не менять форму round-trip'а.
            if (Array.isArray(params.filter)) {
                for (const item of params.filter) query._filters.push(cloneFilterValue(item))
            } else {
                query._filters.push(cloneFilterValue(params.filter))
            }
        }

        if (params.orderBy !== undefined) {
            if (!Array.isArray(params.orderBy)) {
                throw new TustenError('Query.fromParams: orderBy должен быть массивом')
            }
            for (const item of params.orderBy) {
                if (!isObjectValue(item) || typeof item.field !== 'string' || item.field === '') {
                    throw new TustenError('Query.fromParams: некорректный элемент orderBy')
                }
                query.orderBy(item.field, item.desc === true, item.nullPolicy as boolean | undefined)
            }
        }

        if (params.limit !== undefined) query.limit(params.limit)
        if (params.offset !== undefined) query.offset(params.offset)
        if (params.select !== undefined) query.select(params.select)
        if (params.meta !== undefined) query.meta(params.meta)

        return query
    }

    /**
     * Wire-представление для state/JSON-RPC.
     *
     * @returns `{ _type: 'query', ...toParams() }`.
     */
    toJSON(): SerializedQuery {
        return { _type: 'query', ...this.toParams() }
    }

    /**
     * Проверяет wire-представление `Query`.
     *
     * @param value проверяемое значение.
     * @returns `true` для wire-`Query`.
     */
    static isWire(value: unknown): value is SerializedQuery {
        return isWireQuery(value)
    }

    /**
     * Восстанавливает запрос из wire.
     *
     * @param data wire-представление.
     * @returns новый `Query`.
     * @throws {TustenError} если `data` — не wire-`Query`.
     */
    static fromWire(data: SerializedQuery): Query {
        if (!isWireQuery(data)) {
            throw new TustenError("Query.fromWire: ожидался wire-объект { _type: 'query' }")
        }
        return Query.fromParams({
            filter: data.filter,
            orderBy: data.orderBy,
            limit: data.limit,
            offset: data.offset,
            select: data.select,
            meta: data.meta,
        })
    }
}

markBrand(Query.prototype, QUERY_BRAND)

registerWireType('query', (wire) => Query.fromWire(wire as unknown as SerializedQuery))
