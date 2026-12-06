/**
 * Публичные типы tusten, разнесённые по доменам.
 *
 * Баррель сохраняет привычный импорт `from '../types'`; конкретный домен можно
 * импортировать напрямую (`from '../types/route'`) — так меньше связей.
 */

export type {
    TustenRootElementConfig,
    ResolvedRootElement,
    TustenRootConfig,
    ResolvedRootConfig,
    TustenDocumentConfig,
    ResolvedDocumentConfig,
    TustenConfig,
    TustenGlobalLoaders,
    TustenCompressConfig,
    TustenCompressEncoding,
    ResolvedCompressOptions,
    TustenImagesConfig,
    ResolvedImagesConfig,
    TustenImageOutputFormat,
    TustenSpaShellConfig,
    TustenSpaShellMode,
    ResolvedSpaShellConfig,
    TustenI18nConfig,
    ResolvedTustenConfig,
} from './config'

export type { HttpMethod, ServerRoute, ServerPluginDef, ServerPluginsOptions } from './server'

export type { MiddlewareDef } from './middleware'

export type { TustenRouteNavigation, TustenNavigationItem } from './navigation'

export type {
    TustenRoute,
    TustenClientRoute,
    TustenClientRouter,
    TustenRouter,
    CompiledRoute,
    RouteTree,
} from './route'

export type {
    MetaTag,
    MetaResult,
    MetaConfig,
    PageMeta,
    PageHead,
    PageDocument,
    HeadLink,
    FontPreload,
    PageAttributeValue,
} from './meta'

export type { FactoryDef, FactoryMap, FactoryImplementation } from './factory'

export type { ModuleKind, ManifestEntry, Manifest, ScanResult, I18nRegistry } from './manifest'

export type {
    StandardSchemaV1Issue,
    StandardSchemaV1Success,
    StandardSchemaV1Failure,
    StandardSchemaV1Result,
    StandardSchemaV1,
    RpcParamsSchema,
    AuthRequirement,
    RpcObjectMeta,
    RpcMethodMeta,
    RpcParameterMeta,
    RpcFieldMeta,
    RpcResultMeta,
    RpcTypeExtensions,
    RpcUnknownFieldsPolicy,
    RpcKnownTypeDoc,
    RpcTypeDoc,
    RpcFieldDoc,
    RpcParameterDoc,
    RpcResultDoc,
    RpcValidationIssue,
    RpcTypeValidateContext,
    RpcTypeHandler,
    RpcHookContext,
    RpcBeforeHook,
    RpcAfterHook,
    RpcMethodDefinition,
    RpcObjectDefinition,
    RpcMethodDescription,
    RpcObjectDescription,
    RpcDescription,
    RpcContext,
    RpcOptions,
    ResolvedRpcOptions,
    RpcExecutor,
} from './rpc'

export type {
    CrudOp,
    IBinding,
    ServiceOptions,
    ServiceParamsMappers,
    ServiceCacheEntry,
    CallOptions,
    SerializedService,
    SerializedServiceOptions,
    SerializedServiceParamsMappers,
} from './service'

export type {
    AnyRecord,
    FieldSchema,
    RecordState,
    ResponseMeta,
    WireRecord,
    WireRecordSet,
    Property,
    RecordConstructor,
    RecordFromWireOptions,
    RecordOptions,
    RecordSetConstructor,
    RecordSetFromWireOptions,
    RecordSetOptions,
    DataSetListModule,
    DataSetOptions,
    DataSetRecordConstructor,
    DataSource,
    MoveMeta,
    MovePosition,
    MemoryData,
    MemoryOptions,
    SerializedMemory,
    SerializedMemoryOptions,
    QueryCondition,
    QueryListParams,
    QueryNavigation,
    QueryOrderBy,
    QueryParams,
    QuerySorting,
    SerializedQuery,
} from './entity'
