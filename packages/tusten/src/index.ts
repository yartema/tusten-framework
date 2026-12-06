/**
 * Публичный API tusten — client-safe.
 *
 * Всё, что экспортируется из этого файла, безопасно грузить в браузер.
 * Не тянет jiti, fastify, vite и другие node-only зависимости.
 *
 * Server-only API — в `tusten/server`.
 * React-хуки и провайдер — в `tusten/client`.
 */

// Конфиг (pure, без jiti).
export { defineConfig } from './core/define-config'

// Маршруты и глобальные загрузчики.
export { defineRoute } from './core/define-route'
export { defineGlobalLoader } from './core/define-global-loader'

// Классы слайсов (pure TS, без React).
export { AbstractSlice } from './client/slices/AbstractSlice'
export { Slice } from './client/slices/Slice'
export { ListSlice } from './client/slices/ListSlice'
export { ItemSlice } from './client/slices/ItemSlice'
export { SliceRegistry } from './client/slices/SliceRegistry'
export type { SliceListener, SlicePatch, SliceUpdater } from './client/slices/AbstractSlice'

// Data-слой: live-запись/коллекция, транспорт и запросы (client-safe).
export {
    DataSet,
    Query,
    Record,
    RecordSet,
    Memory,
    defineRecord,
    registerRecord,
    defineFunction,
    registerFunction,
    getFunction,
    isWireMemory,
    Field,
    FieldType,
    StringField,
    IntegerField,
    RealField,
    BooleanField,
    DateField,
    UuidField,
    ObjectField,
    ArrayField,
    DEFAULT_WIRE_TYPES,
    TYPE_CONSTRUCTORS,
    createField,
    createFieldForValue,
    inferFieldType,
    registerFieldType,
    resolveFieldType,
    isRecord,
    isRecordSet,
    isDataSet,
    isQuery,
    isService,
    isMemory,
    isSlice,
    isWireQuery,
    serializeValue,
    reviveValue,
    restoreFromPlain,
    toPlainValue,
} from './entity'

// URL-билдер.
export { computePath, matchRoute } from './core/url'
export { buildHref, getRoutes, href, setRoutesCatalog } from './core/routes-catalog'
export type { RouteHrefParams, RouteHrefQuery } from './core/routes-catalog'

// Изображения: конфигурация рантайма и URL-хелперы (client-safe).
export {
    DEFAULT_IMAGE_FORMATS,
    DEFAULT_IMAGE_QUALITY,
    DEFAULT_IMAGE_WIDTHS,
    configureImages,
    getImagesConfig,
    imageMimeType,
    imageSourceFormat,
    imageVariantUrl,
    isOptimizableImageSrc,
    parseImageVariantPath,
} from './core/images'
export type { ImageVariantRequest, TustenImageSourceFormat } from './core/images'

// Ошибки.
export { TustenError } from './core/errors'

// Типы.
export type {
    TustenConfig,
    ResolvedTustenConfig,
    TustenCompressConfig,
    TustenCompressEncoding,
    ResolvedCompressOptions,
    TustenImagesConfig,
    ResolvedImagesConfig,
    TustenImageOutputFormat,
    TustenSpaShellConfig,
    TustenSpaShellMode,
    ResolvedSpaShellConfig,
    TustenRoute,
    TustenRouter,
    FactoryDef,
    FactoryMap,
    FactoryImplementation,
    RouteTree,
    Manifest,
    ManifestEntry,
    ModuleKind,
    ScanResult,
    HttpMethod,
    MiddlewareDef,
    ServerRoute,
    ServerPluginDef,
    ServerPluginsOptions,
    TustenClientRouter,
    TustenClientRoute,
    TustenRouteNavigation,
    TustenNavigationItem,
    ServiceOptions,
    ServiceParamsMappers,
    SerializedService,
    SerializedServiceOptions,
    SerializedServiceParamsMappers,
    CrudOp,
    IBinding,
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
} from './types'
export { RpcError } from './core/errors'
export type { JsonRpcErrorPayload } from './core/errors'
export { Service, isWireService } from './client/rpc/Service'

// Prefetch (изоморфный).
export { runGlobalPrefetch, runPagePrefetch, runPrefetch } from './core/prefetch'
export type { PrefetchContext, PrefetchRegistry, PrefetchResult, PrefetchSliceInfo } from './core/prefetch'
export { resolveMeta } from './core/meta-resolver'
export { toClientRoute, pickClientRoute, collectParentIds, buildClientRoutes } from './core/client-route'
export type { ClientRouteContext } from './core/client-route'

// Каталог навигации (client-safe).
export { buildNavigation, getNavigation, setNavigationCatalog } from './core/navigation'
export type { TustenRootConfig, ResolvedRootConfig, TustenRootElementConfig, ResolvedRootElement } from './types'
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
} from './types'
