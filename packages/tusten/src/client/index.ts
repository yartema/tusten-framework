// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- ambient-тип `i18n!*` — глобальный скрипт, импортом не подключается. В dist ссылку дописывает scripts/postbuild.mjs.
/// <reference path="../../types/i18n.d.ts" />
/**
 * Публичный API клиентской части tusten.
 *
 * Используется как `import { ... } from '@tusten/core/client'`.
 *
 * Здесь только React-специфика и клиентский рантайм. Изоморфные (core-safe)
 * вещи — `defineConfig`, `defineRoute`, `Slice`, `Service`, `TustenError`,
 * prefetch и типы — импортируются из `@tusten/core` и здесь не дублируются.
 */

// React-специфика.
export { RootProvider, useResourceContext } from './context/RootProvider'
export type { TustenContextValue, RootProviderProps } from './context/RootProvider'

export { useSlice } from './hooks/useSlice'
export { useStrictSlice } from './hooks/useStrictSlice'
export { useSliceRef } from './hooks/useSliceRef'
export { useSliceInternal } from './hooks/useSliceInternal'
export type { UseSliceInternalOptions } from './hooks/useSliceInternal'
export { useRecord } from './hooks/useRecord'
export { useRecordSet } from './hooks/useRecordSet'
export { useRouter, getRouter } from './hooks/useRouter'
export type { TustenRouterApi, RouterReloadOptions } from './hooks/useRouter'
export { useNavigation } from './hooks/useNavigation'
export type { TustenNavigation } from './hooks/useNavigation'
export { useQueryState } from './hooks/useQueryState'
export type { UseQueryStateOptions } from './hooks/useQueryState'
export { useHistoryState } from './hooks/useHistoryState'
export { useActiveLink } from './hooks/useActiveLink'
export type { UseActiveLinkOptions } from './hooks/useActiveLink'
export { useNavigationPending } from './hooks/useNavigationPending'
export { NavigationProgress } from './navigation/NavigationProgress'
export type { NavigationProgressProps } from './navigation/NavigationProgress'
export { isNavigationPending, setNavigationPending, subscribeNavigationPending } from './navigation/status'
export { patchQuery } from './navigation/query'
export type { QueryPatch, QueryPatchValue, SetQueryOptions } from './navigation/query'
export { createHistoryState, getHistoryState, readHistoryState } from './navigation/history'
export type { TustenHistoryState } from './navigation/history'
export { isPathActive, isRouteLinkActive } from './navigation/active'
export type { ActiveMatch } from './navigation/active'
export { useRoute } from './hooks/useRoute'
export type { RootControllerProps, RootControllerStatus } from './root-controller'
export { useParams } from './hooks/useParams'
export { useQuery } from './hooks/useQuery'
export { usePathname } from './hooks/usePathname'

export { Link } from './Link'
export type { LinkProps } from './Link'

export { Image } from './Image'
export type { ImageProps } from './Image'

export { Remote } from './rpc/Remote'
export { Outlet, OutletProvider, renderLayoutChain } from './layout'
export { RootErrorBoundary } from './error-boundary'
export type { RootErrorBoundaryProps } from './error-boundary'
export { RootLoading } from './loading'
export { RootNotFound } from './not-found'
// devalue — для `__ROOT_STATE_STR__` (Map, Set, Date, BigInt, cyclic).
export { parse as devalueParse, stringify as devalueStringify } from 'devalue'
export { usePageMeta } from './hooks/usePageMeta'
export type { UsePageMetaOptions } from './hooks/usePageMeta'
export { applyPageMeta, resetPageMeta } from './apply-page-meta'

// i18n: runtime-перевод модулей (`import rk from 'i18n!<Module>'`) и интерполяция.
export { createRk } from './i18n/create-rk'
export type { RkFunction, I18nDictionary, I18nLoader } from './i18n/create-rk'
export { template } from './i18n/template'
export type { TemplateParams } from './i18n/template'
export { getLocale, setLocale, setLocaleResolver } from './i18n/locale'
export type { LocaleResolver } from './i18n/locale'
// Внутреннее: сгенерированные entry (клиентский и SSR) передают сюда данные из HTML.
export { initI18n, loadRegisteredDictionaries, getRegisteredDictionary, setI18nUsageHook } from './i18n/runtime'
export type { I18nBootstrap } from './i18n/runtime'
