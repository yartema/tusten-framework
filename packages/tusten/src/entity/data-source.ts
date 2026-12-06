/**
 * `DataSource` — общий контракт источника данных.
 *
 * Источник отдаёт `DataSet` на выборку и live-записи на CRUD. Контракт
 * повторяет `Types/source/ICrud` (+ `move`): `query` / `read` / `create` /
 * `update` / `move` / `destroy`. Реализуют `Memory` (без сервера) и `Service`
 * (JSON-RPC).
 *
 * @module entity/data-source
 */

import type { DataSet } from './data-set'
import type { Query } from './query'
import type { Record } from './record'
import type { RecordSet } from './record-set'
import type { AnyRecord } from './wire'

/**
 * Позиция при перемещении записи.
 *
 * `before`/`after` — рядом с целевой записью, `on` — внутрь целевой
 * (смена родителя в иерархии).
 */
export type MovePosition = 'before' | 'after' | 'on'

/** Метаданные `move`. */
export interface MoveMeta {
    /** Как позиционировать запись относительно `target`. */
    position?: MovePosition
    /** Поле иерархии (родитель). */
    parentProperty?: string
    /** Имя объекта БЛ (если перемещение уходит в другой объект). */
    objectName?: string
    /** Поле порядка (для источников, которые нумеруют соседей). */
    orderProperty?: string
    /** Запрос, из которого берётся `Sorting`. */
    query?: Query
    /** Любые дополнительные параметры метода. */
    [key: string]: unknown
}

/**
 * Источник данных data-слоя.
 *
 * @template T форма plain-данных записи.
 */
export interface DataSource<T extends object = AnyRecord> {
    /**
     * Выборка записей.
     *
     * @param query фильтр/сортировка/пагинация.
     * @returns контейнер с коллекцией.
     */
    query(query?: Query): Promise<DataSet>
    /**
     * Читает одну запись по ключу.
     *
     * @param key значение ключевого поля.
     * @param meta дополнительные метаданные.
     * @returns live-запись.
     */
    read(key: unknown, meta?: object): Promise<Record<T>>
    /**
     * Создаёт запись.
     *
     * @param data данные новой записи.
     * @param meta дополнительные метаданные.
     * @returns live-запись.
     */
    create(data?: Partial<T> | object, meta?: object): Promise<Record<T>>
    /**
     * Сохраняет изменения записи/коллекции.
     *
     * @param data live-запись или коллекция.
     * @param meta дополнительные метаданные.
     * @returns контейнер с ответом источника (если источник его вернул).
     */
    update(data: Record<T> | RecordSet<T>, meta?: object): Promise<DataSet | void>
    /**
     * Перемещает записи.
     *
     * @param items ключ или массив ключей.
     * @param target ключ целевой записи.
     * @param meta позиция, поле иерархии и дополнительные параметры.
     */
    move(items: unknown | unknown[], target: unknown, meta?: MoveMeta): Promise<void>
    /**
     * Удаляет записи по ключам.
     *
     * @param keys ключ или массив ключей.
     * @param meta дополнительные метаданные.
     */
    destroy(keys: unknown | unknown[], meta?: object): Promise<void>
}
