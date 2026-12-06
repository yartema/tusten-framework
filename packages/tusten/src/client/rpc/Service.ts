import { Remote } from './Remote'
import { isServer, getServerExecutor, getCurrentHeaders, getServerCache } from './server-bridge'
import { JsonRpcErrorPayload, RpcError, TustenError } from '../../core/errors'
import { stringify as devalueStringify } from 'devalue'
import { markBrand, SERVICE_BRAND } from '../../entity/brand'
import { reviveValue, serializeValue } from '../../entity/codec'
import { DataSet } from '../../entity/data-set'
import type { DataSetRecordConstructor, DataSource, MoveMeta } from '../../entity'
import { getFunction, getFunctionName } from '../../entity/functions'
import type { AnyFunction } from '../../entity/functions'
import { isDataSet, isRecord, isRecordSet } from '../../entity/guards'
import { Query } from '../../entity/query'
import { Record as EntityRecord } from '../../entity/record'
import type { RecordConstructor } from '../../entity/record'
import { RecordSet } from '../../entity/record-set'
import { getEntityType, registerWireType } from '../../entity/registry'
import { isObjectValue, type AnyRecord } from '../../entity/wire'
import type {
    CallOptions,
    ServiceCacheEntry,
    ServiceOptions,
    ServiceParamsMappers,
    SerializedService,
    SerializedServiceOptions,
    SerializedServiceParamsMappers,
} from '../../types'

/** JSON-RPC ответ. */
interface JsonRpcResponse<R> {
    jsonrpc: '2.0'
    result?: R
    error?: JsonRpcErrorPayload
    id: string | number | null
}

/** Максимум записей в клиентском кэше (если не задан `cacheMaxEntries`). */
const DEFAULT_CACHE_MAX = 500

/**
 * Проверяет wire-представление `Service`.
 *
 * @param value проверяемое значение.
 * @returns `true` для `{ _type: 'service', options }`.
 */
export function isWireService(value: unknown): value is SerializedService {
    return isObjectValue(value) && value._type === 'service' && isObjectValue(value.options)
}

/**
 * Модульный кэш на клиенте. Один на всё приложение — кросс-страничный,
 * кросс-инстансный. Ограничен LRU (см. `DEFAULT_CACHE_MAX`).
 *
 * На сервере (SSR) используется ALS-кэш (`getServerCache()`), per-request,
 * без LRU — он умирает вместе с запросом.
 */
const clientServiceCache = new Map<string, ServiceCacheEntry>()

/**
 * Помечает ключ как «только что использованный» — перемещает в конец Map,
 * чтобы LRU-эвикция удаляла старые первыми.
 *
 * @param key ключ.
 */
function touchClientCache(key: string): void {
    const entry = clientServiceCache.get(key)
    if (!entry) return
    clientServiceCache.delete(key)
    clientServiceCache.set(key, entry)
}

/**
 * Удаляет старые записи, пока размер не уложится в `max`.
 * Вызывается только на клиенте (серверный кэш — per-request).
 *
 * @param max максимум записей.
 */
function evictClientCache(max: number): void {
    while (clientServiceCache.size > max) {
        const first = clientServiceCache.keys().next()
        if (first.done) break
        clientServiceCache.delete(first.value)
    }
}

/**
 * Клонирует значение результата для кэша.
 *
 * Кэш обязан хранить независимую копию: `wrapWire` отдаёт live-объекты,
 * которые делят wire с исходным значением, и мутация записи не должна
 * протекать в закэшированный raw.
 *
 * @param value значение результата.
 * @returns независимая копия.
 */
function cloneCacheValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(cloneCacheValue)
    if (value instanceof Date) return new Date(value.getTime())
    if (value instanceof Map) {
        const copy = new Map<unknown, unknown>()
        for (const [key, item] of value) copy.set(cloneCacheValue(key), cloneCacheValue(item))
        return copy
    }
    if (value instanceof Set) {
        const copy = new Set<unknown>()
        for (const item of value) copy.add(cloneCacheValue(item))
        return copy
    }
    if (isObjectValue(value)) {
        const copy: AnyRecord = {}
        for (const [key, item] of Object.entries(value)) copy[key] = cloneCacheValue(item)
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
 * Изоморфный JSON-RPC 2.0 клиент с LRU-кэшем.
 *
 * - Клиент: `fetch` + кэш в модульном `Map` (LRU, `cacheMaxEntries`).
 * - Сервер (SSR): executor из ALS + per-request кэш (без LRU).
 *
 * `Service` — источник данных data-слоя: `query`/`read`/`create`/`update`/
 * `move`/`destroy` отдают `DataSet` или live-`Record`, а `call` превращает
 * wire-ответ в live-сущности.
 *
 * @example
 * ```ts
 * const users = new Service({
 *   endpoint: 'Users',
 *   binding: { query: 'List' },
 *   cache: 30_000,
 * })
 * const data = await users.query(new Query().limit(10))
 * data.getAll().getItems()
 * ```
 */
export class Service<T extends object = AnyRecord> extends Remote<T> implements DataSource<T> {
    private _serviceOpts: ServiceOptions<T>

    /**
     * @param opts опции.
     */
    constructor(opts: ServiceOptions<T> = {}) {
        super(opts)
        this._serviceOpts = opts
    }

    /**
     * Ключ кэша: `endpoint.method:devalueStringify(serializeValue(params))`.
     *
     * @param method метод.
     * @param params параметры.
     * @returns ключ.
     */
    private getCacheKey(method: string, params?: unknown): string {
        const endpoint = this._serviceOpts.endpoint ?? ''
        // Live-сущности (`Query`/`Record`/`RecordSet`) devalue не умеет
        // сериализовать как POJO — сначала приводим их к wire/маркерам.
        return `${endpoint}.${method}:${devalueStringify(serializeValue(params ?? {}))}`
    }

    /**
     * Хранилище кэша: ALS (SSR) или модульный `Map` (клиент).
     *
     * @returns `Map` или `null`.
     */
    private getCacheStore(): Map<string, ServiceCacheEntry> | null {
        if (isServer()) return getServerCache()
        return clientServiceCache
    }

    /**
     * Низкоуровневый JSON-RPC вызов (без кэша).
     *
     * @param method имя метода.
     * @param params параметры.
     * @returns `Response`.
     */
    async callRaw(method: string, params?: unknown): Promise<Response> {
        const fullMethod = this._serviceOpts.endpoint ? `${this._serviceOpts.endpoint}.${method}` : method

        // `callRaw` остаётся низкоуровневым: params сериализуются, результат
        // не оживляется. Wire/маркеры — единственный транспортный формат.
        const payload = JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: fullMethod,
            params: serializeValue(params ?? {}, `$params.${method}`),
        })

        return this.executeRequest(payload)
    }

    /**
     * JSON-RPC вызов с кэшем.
     *
     * Кэш хранит **raw** результат (wire/plain), а `wrapWire` применяется на
     * каждом чтении: live-объекты не мутируют кэш между вызовами.
     *
     * @param method имя метода.
     * @param params параметры.
     * @param opts per-call опции (`{ cache }`).
     * @returns `result` (wire-записи/коллекции — live).
     * @throws {RpcError} при `error` в ответе.
     */
    async call<R = unknown>(method: string, params?: unknown, opts?: CallOptions): Promise<R>
    /**
     * JSON-RPC вызов с кэшем.
     *
     * @param method имя метода.
     * @param params параметры.
     * @param opts per-call опции (`{ cache }`).
     * @returns `result` (wire-записи/коллекции — live).
     * @throws {RpcError} при `error` в ответе.
     */
    async call<P = unknown, R = unknown>(method: string, params?: P, opts?: CallOptions): Promise<R>
    async call(method: string, params?: unknown, opts?: CallOptions): Promise<unknown> {
        const cacheTtl = opts?.cache !== undefined ? opts.cache : this._serviceOpts.cache
        const useCache = typeof cacheTtl === 'number' && cacheTtl > 0
        const store = useCache ? this.getCacheStore() : null
        const cacheKey = useCache ? this.getCacheKey(method, params) : ''

        if (store && cacheKey) {
            const cached = store.get(cacheKey)
            if (cached && cached.expiresAt > Date.now()) {
                // LRU: только для клиентского кэша
                if (!isServer()) touchClientCache(cacheKey)
                return this.reviveResult(cloneCacheValue(cached.value))
            }
            if (cached) store.delete(cacheKey)
        }

        const res = await this.callRaw(method, params)
        const data = (await res.json()) as JsonRpcResponse<unknown>
        if (data.error) throw new RpcError(data.error)
        const raw = data.result

        if (store && cacheKey && typeof cacheTtl === 'number') {
            store.set(cacheKey, {
                value: cloneCacheValue(raw),
                expiresAt: Date.now() + cacheTtl,
            })
            // LRU-эвикция — только на клиенте
            if (!isServer()) {
                evictClientCache(this._serviceOpts.cacheMaxEntries ?? DEFAULT_CACHE_MAX)
            }
        }

        return this.reviveResult(raw)
    }

    /**
     * Оживляет результат JSON-RPC: wire → live, маркеры → сущности.
     *
     * Сначала `wrapWire` (подставляет `record`/`keyProperty` сервиса), затем
     * `reviveValue` (оживляет `Query`/`Memory`/`Service`/функции и вложенные
     * wire-значения в plain-ответах).
     *
     * @param value результат JSON-RPC (wire/plain).
     * @returns live/plain значение.
     */
    protected reviveResult<R = unknown>(value: R): R {
        return reviveValue(this.wrapWire(value)) as R
    }

    /**
     * Инвалидирует кэш.
     *
     * - `invalidate()` — всё для текущего `endpoint`.
     * - `invalidate(method)` — все ключи метода.
     * - `invalidate(method, params)` — точечно.
     *
     * @param method метод.
     * @param params параметры.
     */
    invalidate(method?: string, params?: unknown): void {
        const store = this.getCacheStore()
        if (!store) return

        const endpoint = this._serviceOpts.endpoint ?? ''

        if (method === undefined) {
            const prefix = `${endpoint}.`
            for (const key of store.keys()) {
                if (key.startsWith(prefix)) store.delete(key)
            }
            return
        }

        if (params === undefined) {
            const prefix = `${endpoint}.${method}:`
            for (const key of store.keys()) {
                if (key.startsWith(prefix)) store.delete(key)
            }
            return
        }

        store.delete(this.getCacheKey(method, params))
    }

    /**
     * Очищает **всё** клиентское кэш-хранилище (кросс-инстанс).
     * На сервере — no-op (ALS-кэш умирает вместе с запросом).
     */
    static invalidateAll(): void {
        clientServiceCache.clear()
    }

    /**
     * Текущий размер клиентского кэша (для тестов / отладки).
     *
     * @returns количество записей.
     */
    static cacheSize(): number {
        return clientServiceCache.size
    }

    /**
     * Выборка записей через `binding.query`.
     *
     * По умолчанию `Query` превращается в аргументы списочного метода БЛ:
     * `Filter`, `Sorting`, `Navigation`, `AdditionalFields`.
     *
     * @param query фильтр/сортировка/пагинация.
     * @param opts per-call опции.
     * @returns контейнер с коллекцией.
     */
    async query(query?: Query, opts?: CallOptions): Promise<DataSet> {
        const normalized = query ?? new Query()
        const params = this._serviceOpts.queryMapper
            ? this._serviceOpts.queryMapper(normalized)
            : normalized.toListParams()
        const result = await this.call<unknown, unknown>(this.resolveMethod('query'), params, opts)
        return this.toDataSet(result)
    }

    /**
     * Читает одну запись по ключу через `binding.read`.
     *
     * @param key значение ключевого поля.
     * @param meta дополнительные параметры запроса.
     * @param opts per-call опции.
     * @returns live-запись.
     * @throws {TustenError} если сервер не вернул запись.
     */
    async read(key: unknown, meta?: object, opts?: CallOptions): Promise<EntityRecord<T>> {
        const params = this._serviceOpts.paramsMapper?.read
            ? this._serviceOpts.paramsMapper.read(key, meta)
            : this._mergeMeta({ [this.getKeyProperty()]: key }, meta)
        const result = await this.call<unknown, unknown>(this.resolveMethod('read'), params, opts)
        const record = this.toDataSet(result).getRow<T>(this._serviceOpts.recordProperty)
        if (!record) {
            throw new TustenError(`Service.read: запись с ключом "${String(key)}" не найдена`)
        }
        return record
    }

    /**
     * Создаёт запись через `binding.create`.
     *
     * @param data данные новой записи.
     * @param meta дополнительные параметры запроса.
     * @param opts per-call опции.
     * @returns live-запись.
     * @throws {TustenError} если сервер не вернул запись.
     */
    async create(data: Partial<T> | object = {}, meta?: object, opts?: CallOptions): Promise<EntityRecord<T>> {
        const params = this._serviceOpts.paramsMapper?.create
            ? this._serviceOpts.paramsMapper.create(data as Partial<T>, meta)
            : this._mergeMeta({ ...(data ?? {}) }, meta)
        const result = await this.call<unknown, unknown>(this.resolveMethod('create'), params, opts)
        const record = this.toDataSet(result).getRow<T>(this._serviceOpts.recordProperty)
        if (!record) {
            throw new TustenError('Service.create: сервер не вернул созданную запись (getRow)')
        }
        return record
    }

    /**
     * Сохраняет изменения записи/коллекции через `binding.update`.
     *
     * После успешного ответа изменения фиксируются (`acceptChanges`): запись
     * перестаёт быть `changed`/`new`, а изменения не уходят повторно.
     *
     * @param data live-запись или коллекция.
     * @param meta дополнительные параметры запроса.
     * @param opts per-call опции.
     * @returns контейнер с ответом сервера.
     */
    async update(data: EntityRecord<T> | RecordSet<T>, meta?: object, opts?: CallOptions): Promise<DataSet | void> {
        const params = this._serviceOpts.paramsMapper?.update
            ? this._serviceOpts.paramsMapper.update(data, meta)
            : this._mergeMeta(this._updateParams(data), meta)

        const result = await this.call<unknown, unknown>(this.resolveMethod('update'), params, opts)
        if (isRecordSet(data)) (data as unknown as RecordSet<T>).acceptChanges()
        else data.acceptChanges()
        return this.toDataSet(result)
    }

    /**
     * Перемещает записи через `binding.move`.
     *
     * По умолчанию отправляет `{ ObjectId, DestinationId, ...meta }`; позиция
     * (`before`/`after`/`on`) уходит как `Order`, поле иерархии — как
     * `HierarchyName`.
     *
     * @param items ключ или массив ключей.
     * @param target ключ целевой записи.
     * @param meta позиция, поле иерархии и дополнительные параметры.
     * @param opts per-call опции.
     */
    async move(items: unknown | unknown[], target: unknown, meta: MoveMeta = {}, opts?: CallOptions): Promise<void> {
        const params = this._serviceOpts.paramsMapper?.move
            ? this._serviceOpts.paramsMapper.move(items, target, meta)
            : this._moveParams(items, target, meta)
        await this.call(this.resolveMethod('move'), params, opts)
    }

    /**
     * Удаляет записи через `binding.destroy`.
     *
     * @param keys ключ или массив ключей.
     * @param meta дополнительные параметры запроса.
     * @param opts per-call опции.
     */
    async destroy(keys: unknown | unknown[], meta?: object, opts?: CallOptions): Promise<void> {
        const params = this._serviceOpts.paramsMapper?.destroy
            ? this._serviceOpts.paramsMapper.destroy(keys, meta)
            : this._mergeMeta({ [this.getKeyProperty()]: keys }, meta)
        await this.call(this.resolveMethod('destroy'), params, opts)
    }

    /**
     * Ключевое поле записей.
     *
     * @returns имя ключа (по умолчанию `id`).
     */
    getKeyProperty(): string {
        return this._serviceOpts.keyProperty ?? 'id'
    }

    /**
     * Wire-представление `Service`.
     *
     * `record` сохраняется как `entityName`, мапперы — как имена
     * зарегистрированных функций (`defineFunction`). Кэш не сериализуется.
     *
     * @returns `{ _type: 'service', options }`.
     * @throws {TustenError} если маппер не зарегистрирован.
     */
    toJSON(): SerializedService {
        const source = this._serviceOpts
        const options: SerializedServiceOptions = {}

        if (source.url !== undefined) options.url = source.url
        if (source.endpoint !== undefined) options.endpoint = source.endpoint
        if (source.method !== undefined) options.method = source.method
        if (source.binding !== undefined) options.binding = { ...source.binding }
        if (source.timeout !== undefined) options.timeout = source.timeout
        if (source.cache !== undefined) options.cache = source.cache
        if (source.cacheMaxEntries !== undefined) options.cacheMaxEntries = source.cacheMaxEntries
        if (source.keyProperty !== undefined) options.keyProperty = source.keyProperty
        if (source.itemsProperty !== undefined) options.itemsProperty = source.itemsProperty
        if (source.metaProperty !== undefined) options.metaProperty = source.metaProperty
        if (source.recordProperty !== undefined) options.recordProperty = source.recordProperty
        if (source.updateOnlyChanged !== undefined) options.updateOnlyChanged = source.updateOnlyChanged
        if (source.record?.entityName) options.record = source.record.entityName

        const queryMapper = this._serializeFunction(source.queryMapper, 'queryMapper')
        if (queryMapper) options.queryMapper = queryMapper

        const paramsMapper = this._serializeParamsMappers(source.paramsMapper)
        if (paramsMapper) options.paramsMapper = paramsMapper

        return { _type: 'service', options }
    }

    /**
     * Проверяет wire-представление `Service`.
     *
     * @param value проверяемое значение.
     * @returns `true` для wire-`Service`.
     */
    static isWire(value: unknown): value is SerializedService {
        return isWireService(value)
    }

    /**
     * Восстанавливает `Service` из wire.
     *
     * @param data wire-представление.
     * @returns новый `Service`.
     * @throws {TustenError} если `data` — не wire-`Service`.
     */
    static fromWire<T extends object = AnyRecord>(data: SerializedService): Service<T> {
        if (!isWireService(data)) {
            throw new TustenError("Service.fromWire: ожидался wire-объект { _type: 'service' }")
        }

        const source = data.options
        const options: ServiceOptions<T> = {}

        if (source.url !== undefined) options.url = source.url
        if (source.endpoint !== undefined) options.endpoint = source.endpoint
        if (source.method !== undefined) options.method = source.method
        if (source.binding !== undefined) options.binding = { ...source.binding }
        if (source.timeout !== undefined) options.timeout = source.timeout
        if (source.cache !== undefined) options.cache = source.cache
        if (source.cacheMaxEntries !== undefined) options.cacheMaxEntries = source.cacheMaxEntries
        if (source.keyProperty !== undefined) options.keyProperty = source.keyProperty
        if (source.itemsProperty !== undefined) options.itemsProperty = source.itemsProperty
        if (source.metaProperty !== undefined) options.metaProperty = source.metaProperty
        if (source.recordProperty !== undefined) options.recordProperty = source.recordProperty
        if (source.updateOnlyChanged !== undefined) options.updateOnlyChanged = source.updateOnlyChanged

        if (source.record) {
            const record = getEntityType(source.record) as RecordConstructor<T> | undefined
            if (record) options.record = record
            else if (process.env.NODE_ENV !== 'production') {
                console.warn(`[tusten] Service.fromWire: сущность "${source.record}" не зарегистрирована`)
            }
        }

        const queryMapper = Service._restoreFunction(source.queryMapper, 'queryMapper')
        if (queryMapper) options.queryMapper = queryMapper as (query: Query) => unknown

        if (source.paramsMapper) {
            const mapper: ServiceParamsMappers<T> = {}
            const read = Service._restoreFunction(source.paramsMapper.read, 'paramsMapper.read')
            const create = Service._restoreFunction(source.paramsMapper.create, 'paramsMapper.create')
            const update = Service._restoreFunction(source.paramsMapper.update, 'paramsMapper.update')
            const move = Service._restoreFunction(source.paramsMapper.move, 'paramsMapper.move')
            const destroy = Service._restoreFunction(source.paramsMapper.destroy, 'paramsMapper.destroy')
            if (read) mapper.read = read as (key: unknown, meta?: object) => unknown
            if (create) mapper.create = create as (data?: Partial<T>, meta?: object) => unknown
            if (update) {
                mapper.update = update as (data: EntityRecord<T> | RecordSet<T>, meta?: object) => unknown
            }
            if (move) mapper.move = move as (items: unknown | unknown[], target: unknown, meta?: object) => unknown
            if (destroy) mapper.destroy = destroy as (key: unknown | unknown[], meta?: object) => unknown
            if (Object.keys(mapper).length > 0) options.paramsMapper = mapper
        }

        return new Service<T>(options)
    }

    /**
     * Превращает wire-ответ в live-сущности.
     *
     * Обходит массивы и plain-контейнеры (`{ items }`, `{ item }`), чтобы
     * подставить `record`/`keyProperty` сервиса и во вложенные wire-записи.
     *
     * @param value результат JSON-RPC.
     * @returns live-`Record`/`RecordSet` или исходное значение.
     */
    protected wrapWire<R = unknown>(value: R): R {
        if (value === null || typeof value !== 'object') return value
        if (isRecord(value) || isRecordSet(value) || isDataSet(value)) return value

        const record = this._serviceOpts.record as RecordConstructor<AnyRecord> | undefined

        if (EntityRecord.isWire(value)) {
            return EntityRecord.fromWire(value, {
                keyProperty: this.getKeyProperty(),
                record,
            }) as unknown as R
        }

        if (RecordSet.isWire(value)) {
            return RecordSet.fromWire(value, {
                keyProperty: this.getKeyProperty(),
                record,
            }) as unknown as R
        }

        if (Array.isArray(value)) {
            return value.map((item) => this.wrapWire(item)) as unknown as R
        }

        // Plain-контейнер (`{ items }`, `{ item }`) может содержать wire
        // внутри: подставляем класс сервиса и в вложенные записи.
        if (isPlainObject(value)) {
            const result: AnyRecord = {}
            for (const [key, item] of Object.entries(value)) result[key] = this.wrapWire(item)
            return result as unknown as R
        }

        return value
    }

    /**
     * Оборачивает результат в `DataSet`.
     *
     * @param value wire/live/plain результат.
     * @returns транспортный контейнер.
     */
    protected toDataSet(value: unknown): DataSet {
        if (isDataSet(value)) return value as unknown as DataSet

        const raw = isRecord(value) || isRecordSet(value) ? value.toJSON() : (value ?? {})
        const isWire = EntityRecord.isWire(raw) || RecordSet.isWire(raw)

        return new DataSet({
            rawData: raw,
            isWire,
            record: this._serviceOpts.record as unknown as DataSetRecordConstructor | undefined,
            keyProperty: this.getKeyProperty(),
            itemsProperty: this._serviceOpts.itemsProperty,
            metaProperty: this._serviceOpts.metaProperty,
        })
    }

    /**
     * Параметры `update`: полный набор полей или только изменения.
     *
     * @param data запись или коллекция.
     * @returns plain-данные для отправки.
     */
    private _updateParams(data: EntityRecord<T> | RecordSet<T>): unknown {
        if (isRecordSet(data)) {
            const set = data as unknown as RecordSet<T>
            return this._serviceOpts.updateOnlyChanged
                ? set.getAll().map((record) => record.getChanges())
                : set.getItems()
        }

        const record = data as EntityRecord<T>
        return this._serviceOpts.updateOnlyChanged ? record.getChanges() : record.getRawData()
    }

    /**
     * Параметры `move` по умолчанию.
     *
     * Имена совпадают с `Types/source/SbisService`: `ObjectId`,
     * `DestinationId`, `Order`, `HierarchyName`, `ObjectName`, `Sorting`.
     *
     * @param items ключ или массив ключей.
     * @param target ключ целевой записи.
     * @param meta метаданные перемещения.
     * @returns plain-параметры для JSON-RPC.
     */
    private _moveParams(items: unknown | unknown[], target: unknown, meta: MoveMeta): unknown {
        const params: AnyRecord = {
            ObjectId: items,
            DestinationId: target,
        }

        if (meta.position !== undefined) params.Order = meta.position
        if (meta.parentProperty !== undefined) params.HierarchyName = meta.parentProperty
        if (meta.objectName !== undefined) params.ObjectName = meta.objectName
        if (meta.orderProperty !== undefined) params.IndexNumber = meta.orderProperty
        if (meta.query) params.Sorting = meta.query.toListParams().Sorting

        // Прочие ключи meta уходят как есть — BL-метод может их понимать.
        const reserved = new Set(['position', 'parentProperty', 'objectName', 'orderProperty', 'query'])
        for (const [key, value] of Object.entries(meta)) {
            if (reserved.has(key) || key in params) continue
            params[key] = value
        }

        return params
    }

    /**
     * Добавляет метаданные к параметрам запроса.
     *
     * @param base базовые параметры.
     * @param meta дополнительные параметры.
     * @returns объединённый объект.
     */
    private _mergeMeta(base: unknown, meta?: object): unknown {
        if (!meta) return base
        if (Array.isArray(base) || typeof base !== 'object' || base === null) return base
        return { ...(base as AnyRecord), ...meta }
    }

    /**
     * Сериализует ссылку на функцию.
     *
     * @param fn функция.
     * @param path путь для сообщения об ошибке.
     * @returns имя функции или `undefined`.
     * @throws {TustenError} если функция не зарегистрирована.
     */
    private _serializeFunction(fn: AnyFunction | undefined, path: string): string | undefined {
        if (!fn) return undefined
        const name = getFunctionName(fn)
        if (!name) {
            throw new TustenError(
                `Service.toJSON: функция "${path}" не зарегистрирована; используйте defineFunction(name, fn)`,
            )
        }
        return name
    }

    /**
     * Сериализует мапперы CRUD.
     *
     * @param mapper мапперы.
     * @returns имена функций или `undefined`.
     * @throws {TustenError} если функция не зарегистрирована.
     */
    private _serializeParamsMappers(
        mapper: ServiceParamsMappers<T> | undefined,
    ): SerializedServiceParamsMappers | undefined {
        if (!mapper) return undefined

        const result: SerializedServiceParamsMappers = {}
        const read = this._serializeFunction(mapper.read, 'paramsMapper.read')
        const create = this._serializeFunction(mapper.create, 'paramsMapper.create')
        const update = this._serializeFunction(mapper.update, 'paramsMapper.update')
        const move = this._serializeFunction(mapper.move, 'paramsMapper.move')
        const destroy = this._serializeFunction(mapper.destroy, 'paramsMapper.destroy')

        if (read) result.read = read
        if (create) result.create = create
        if (update) result.update = update
        if (move) result.move = move
        if (destroy) result.destroy = destroy

        return Object.keys(result).length > 0 ? result : undefined
    }

    /**
     * Восстанавливает функцию из реестра.
     *
     * @param name имя функции.
     * @param path путь для предупреждения.
     * @returns функция или `undefined`.
     */
    private static _restoreFunction(name: string | undefined, path: string): AnyFunction | undefined {
        if (!name) return undefined
        const fn = getFunction(name)
        if (!fn && process.env.NODE_ENV !== 'production') {
            console.warn(`[tusten] Service.fromWire: функция "${path}" ("${name}") не зарегистрирована`)
        }
        return fn
    }

    /**
     * URL endpoint.
     *
     * @returns URL.
     */
    protected getUrl(): string {
        return this._serviceOpts.url ?? '/service'
    }

    /**
     * Заголовки (на сервере — из ALS).
     *
     * @returns headers.
     */
    protected prepareHeaders(): Record<string, string> {
        const base: Record<string, string> = { 'content-type': 'application/json' }
        if (isServer()) Object.assign(base, getCurrentHeaders())
        return base
    }

    /**
     * Изоморфный execute.
     *
     * @param payload JSON-RPC payload.
     * @returns `Response`.
     */
    protected async executeRequest(payload: string): Promise<Response> {
        if (isServer()) {
            const executor = getServerExecutor()
            if (executor) return executor(payload, this.prepareHeaders())
        }
        return fetch(this.getUrl(), {
            method: 'POST',
            headers: this.prepareHeaders(),
            body: payload,
            credentials: 'same-origin',
        })
    }
}

markBrand(Service.prototype, SERVICE_BRAND)

registerWireType('service', (wire) => Service.fromWire(wire as unknown as SerializedService))
