/**
 * Server-only API tusten.
 *
 * Всё, что экспортируется из этого файла, требует Node.js и тянет
 * jiti/fastify/vite. Не импортировать в браузер.
 */

// Конфиг.
export { loadConfig } from './core/config'

// Резолвер, сканер, дерево, манифест.
export { resolveModule } from './core/resolver'
export { scan } from './core/scanner'
export { buildRouteTree } from './core/route-tree'
export { buildManifest } from './core/manifest'

// Сервер.
export { createServer } from './server/create-server'
export type { CreateServerOptions, TustenServerMode } from './server/create-server'

export { createDevModuleLoader, createProdModuleLoader } from './server/module-loader'

export { serializeState, stringifyState } from './server/serialize'
export type { SerializedState } from './server/serialize'

// Vite-плагин.
export { tustenPlugin } from './vite/plugin'
export type { TustenVitePluginOptions } from './vite/plugin'
// i18n-заглушка для тестов (Vitest): `i18n!X` → `rk(key) => key`.
export { i18nTestPlugin } from './vite/i18n-test'

// Build.
export { buildProject } from './build/build'
export type { BuildProjectOptions } from './build/build'
export { buildClient } from './build/build-client'
export type { BuildClientOptions } from './build/build-client'
export { buildServer } from './build/build-server'
export type { BuildServerOptions } from './build/build-server'
export { collectFactoryModules } from './build/collect-factories'

export { defineServerRoutes } from './core/define-server-routes'
export { defineServerPlugins } from './core/define-server-plugins'
export { loadServerRoutes } from './server/server-routes-loader'
export { loadServerPlugins } from './server/server-plugins-loader'
export { registerServerPlugins, registerServerRoutes } from './server/api-register'
export type {
    ApiRouteContext,
    ApiMiddlewareContext,
    ApiRouteHandler,
    ApiMiddlewareHandler,
} from './server/api-register'
export { loadMiddleware } from './server/middleware-loader'
export { runServerMiddleware } from './server/run-server-middleware'
export type { ServerMiddlewareContext, ServerMiddlewareResult } from './server/run-server-middleware'
export type { MiddlewareSide, MiddlewareFn } from './server/middleware-loader'
export { defineObject } from './core/define-object'
export { scanRpcObjects } from './server/rpc-scanner'
export { RpcRegistry } from './server/rpc-registry'
export type { RpcRegisteredMethod } from './server/rpc-registry'
export { registerRpcType, describeRpcTypeDoc } from './server/rpc-types'
export type { RpcTypeHandler, RpcTypeValidateContext } from './types'
// RPC — типы, которые прикладник использует в *.meta.ts.
export type {
    RpcContext,
    RpcObjectDefinition,
    RpcMethodDefinition,
    RpcMethodDescription,
    RpcObjectDescription,
    RpcDescription,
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
    RpcHookContext,
    RpcBeforeHook,
    RpcAfterHook,
    RpcOptions,
    ResolvedRpcOptions,
    RpcExecutor,
    StandardSchemaV1,
    StandardSchemaV1Issue,
    StandardSchemaV1Result,
    StandardSchemaV1Success,
    StandardSchemaV1Failure,
} from './types'
export { createRpcHandler } from './server/rpc-handler'
export type { RpcHandlerOptions } from './server/rpc-handler'
export { createRpcExecutor } from './server/rpc-executor'
export { runWithRpcContext, getRpcContext, parseCookieHeader } from './server/rpc/als'
export type { RpcAlsContext } from './server/rpc/als'
