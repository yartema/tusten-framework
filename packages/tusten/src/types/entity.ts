/**
 * Общие типы data-слоя.
 *
 * Канонические определения живут в `entity/`; здесь — реэкспорт для
 * привычного импорта `from '../types'`.
 */

export type { AnyRecord, FieldSchema, RecordState, ResponseMeta, WireRecord, WireRecordSet } from '../entity/wire'
export type { Property, RecordConstructor, RecordFromWireOptions, RecordOptions } from '../entity/record'
export type { RecordSetConstructor, RecordSetFromWireOptions, RecordSetOptions } from '../entity/record-set'
export type { DataSetListModule, DataSetOptions, DataSetRecordConstructor } from '../entity/data-set'
export type { DataSource, MoveMeta, MovePosition } from '../entity/data-source'
export type { MemoryData, MemoryOptions, SerializedMemory, SerializedMemoryOptions } from '../entity/memory'
export type {
    QueryCondition,
    QueryListParams,
    QueryNavigation,
    QueryOrderBy,
    QueryParams,
    QuerySorting,
    SerializedQuery,
} from '../entity/query'
