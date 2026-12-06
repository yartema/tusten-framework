import type { Query } from '../entity/query'
import type { Record as EntityRecord, RecordConstructor } from '../entity/record'
import type { RecordSet } from '../entity/record-set'
import type { AnyRecord } from '../entity/wire'

/** CRUD-операции для `IBinding`. */
export type CrudOp = 'read' | 'query' | 'create' | 'update' | 'move' | 'destroy'

/**
 * Соответствие CRUD-методов `Service` именам методов объекта БЛ.
 *
 * Если не задано — дефолты: `read → Read`, `query → List`,
 * `create → Create`, `update → Update`, `move → Move`, `destroy → Delete`.
 */
export type IBinding = Partial<Record<CrudOp, string>>

/**
 * Мапперы параметров CRUD-методов `Service`.
 *
 * Позволяют подстроить форму запроса под конкретный серверный метод
 * (например, `update: (record) => ({ id: record.getKey(), changes: record.getChanges() })`).
 *
 * @template T форма plain-данных записи.
 */
export interface ServiceParamsMappers<T extends object = AnyRecord> {
    /** Параметры `read` (по умолчанию `{ [keyProperty]: key }`). */
    read?: (key: unknown, meta?: object) => unknown
    /** Параметры `create` (по умолчанию — данные записи). */
    create?: (data?: Partial<T>, meta?: object) => unknown
    /** Параметры `update` (по умолчанию — данные записи или изменения). */
    update?: (data: EntityRecord<T> | RecordSet<T>, meta?: object) => unknown
    /** Параметры `move` (по умолчанию — `{ ObjectId, DestinationId, ...meta }`). */
    move?: (items: unknown | unknown[], target: unknown, meta?: object) => unknown
    /** Параметры `destroy` (по умолчанию `{ [keyProperty]: key }`). */
    destroy?: (key: unknown | unknown[], meta?: object) => unknown
}

/** Опции `Service`. */
export interface ServiceOptions<T extends object = AnyRecord> {
    /** URL endpoint. По умолчанию `/service`. */
    url?: string
    /** Имя объекта БЛ (`Users`, `Staff`, ...). */
    endpoint?: string
    /** Конкретный метод (`List`) — для `call`-style без binding. */
    method?: string
    /** Маппинг CRUD → метод. */
    binding?: IBinding
    /** Таймаут запроса в миллисекундах. */
    timeout?: number
    /**
     * TTL кэша по умолчанию (ms). Не задан / `0` — кэш выключен.
     * Per-call override — `call(method, params, { cache })`.
     */
    cache?: number
    /**
     * Максимум записей в клиентском кэше (LRU-эвикция).
     * По умолчанию 500. На сервере (per-request) не применяется.
     */
    cacheMaxEntries?: number
    /** Ключевое поле записей. По умолчанию `id`. */
    keyProperty?: string
    /** Класс записей, который источник подставляет в `DataSet`. */
    record?: RecordConstructor<T>
    /** Свойство со списком в plain-ответе (по умолчанию `items`). */
    itemsProperty?: string
    /** Свойство с метаданными в plain-ответе (по умолчанию `meta`). */
    metaProperty?: string
    /** Свойство с одной записью в plain-ответе (по умолчанию `item`). */
    recordProperty?: string
    /** Маппер `Query → params` (по умолчанию `query.toParams()`). */
    queryMapper?: (query: Query) => unknown
    /** Мапперы параметров CRUD-методов. */
    paramsMapper?: ServiceParamsMappers<T>
    /**
     * Отправлять в `update` только изменения (`getChanges()`) вместо
     * полного набора полей. По умолчанию `false`.
     */
    updateOnlyChanged?: boolean
}

/** Запись в кэше `TustenService`. */
export interface ServiceCacheEntry {
    /** Результат вызова. */
    value: unknown
    /** Timestamp истечения (ms, `Date.now()`). */
    expiresAt: number
}

/** Опции per-call (`service.call(method, params, opts)`). */
export interface CallOptions {
    /** TTL кэша для этого вызова (ms). `false` — не кэшировать. */
    cache?: number | false
}

/**
 * Ссылки на зарегистрированные функции в wire-представлении `Service`.
 *
 * Сами функции в JSON не помещаются: `toJSON` пишет имя из реестра
 * `defineFunction`, `fromWire` достаёт функцию обратно.
 */
export interface SerializedServiceParamsMappers {
    /** Имя функции-маппера `read`. */
    read?: string
    /** Имя функции-маппера `create`. */
    create?: string
    /** Имя функции-маппера `update`. */
    update?: string
    /** Имя функции-маппера `move`. */
    move?: string
    /** Имя функции-маппера `destroy`. */
    destroy?: string
}

/**
 * Опции `Service` в wire-представлении.
 *
 * `record` — `entityName` класса, `queryMapper`/`paramsMapper` — имена
 * зарегистрированных функций. Кэш не сериализуется.
 */
export interface SerializedServiceOptions {
    /** URL endpoint. */
    url?: string
    /** Имя объекта БЛ. */
    endpoint?: string
    /** Конкретный метод. */
    method?: string
    /** Маппинг CRUD → метод. */
    binding?: IBinding
    /** Таймаут запроса. */
    timeout?: number
    /** TTL кэша по умолчанию. */
    cache?: number
    /** Максимум записей кэша. */
    cacheMaxEntries?: number
    /** Ключевое поле. */
    keyProperty?: string
    /** `entityName` класса записи. */
    record?: string
    /** Свойство со списком. */
    itemsProperty?: string
    /** Свойство с метаданными. */
    metaProperty?: string
    /** Свойство с одной записью. */
    recordProperty?: string
    /** Отправлять только изменения. */
    updateOnlyChanged?: boolean
    /** Имя функции-маппера `Query → params`. */
    queryMapper?: string
    /** Имена функций-мапперов CRUD. */
    paramsMapper?: SerializedServiceParamsMappers
}

/** Wire-представление `Service` для state и JSON-RPC. */
export interface SerializedService {
    /** Маркер типа. */
    _type: 'service'
    /** Опции источника. */
    options: SerializedServiceOptions
}
