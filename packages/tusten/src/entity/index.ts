/**
 * Публичный barrel entity-слоя.
 *
 * Слой client-safe: без `node:*`, `fastify`, `vite`, `jiti`.
 *
 * @module entity
 */

export { Base } from './base'
export { DataSet } from './data-set'
export type { DataSetListModule, DataSetOptions, DataSetRecordConstructor } from './data-set'
export type { DataSource, MoveMeta, MovePosition } from './data-source'
export { assertLiveState, restoreFromPlain, reviveValue, serializeValue, toPlainValue } from './codec'
export { Memory, isWireMemory } from './memory'
export type { MemoryData, MemoryOptions, SerializedMemory, SerializedMemoryOptions } from './memory'
export { clearFunctionRegistry, defineFunction, getFunction, getFunctionName, registerFunction } from './functions'
export type { AnyFunction } from './functions'
export { Query, isWireQuery } from './query'
export type {
    QueryCondition,
    QueryListParams,
    QueryNavigation,
    QueryOrderBy,
    QueryParams,
    QuerySorting,
    SerializedQuery,
} from './query'
export { Record, defineRecord, registerRecord } from './record'
export type { Property, RecordConstructor, RecordFromWireOptions, RecordOptions } from './record'
export { RecordSet } from './record-set'
export type { RecordSetConstructor, RecordSetFromWireOptions, RecordSetOptions } from './record-set'
export { clearEntityRegistry, getEntityType, getWireType, registerEntityType, registerWireType } from './registry'
export type { WireTypeReviver } from './registry'
export { isDataSet, isMemory, isQuery, isRecord, isRecordSet, isService, isSlice } from './guards'
export {
    DATA_SET_BRAND,
    MEMORY_BRAND,
    QUERY_BRAND,
    RECORD_BRAND,
    RECORD_SET_BRAND,
    SERVICE_BRAND,
    SLICE_BRAND,
    hasBrand,
    markBrand,
} from './brand'
export {
    Field,
    FieldType,
    ArrayField,
    BooleanField,
    DateField,
    IntegerField,
    ObjectField,
    RealField,
    StringField,
    UuidField,
    DEFAULT_WIRE_TYPES,
    TYPE_CONSTRUCTORS,
    createField,
    createFieldForValue,
    inferFieldType,
    registerFieldType,
    resolveFieldType,
} from './field'
export type { FieldConstructor } from './field'
export { isObjectValue, isWireRecord, isWireRecordSet } from './wire'
export type { AnyRecord, FieldSchema, RecordState, ResponseMeta, WireRecord, WireRecordSet } from './wire'
