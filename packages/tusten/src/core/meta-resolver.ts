import { Service } from '../client/rpc/Service'
import { mergeDocumentAttributes } from './document-attrs'
import { mergePageHead } from './head'
import { TustenError } from './errors'
import type {
    MetaConfig,
    MetaResult,
    MetaTag,
    PageDocument,
    PageHead,
    PageMeta,
    TustenRoute,
    TustenRouter,
} from '../types'

const DEFAULT_TITLE = 'Страница'

/**
 * Разбирает `'Blogs.ReadMetaInfo'` → `{ endpoint: 'Blogs', method: 'ReadMetaInfo' }`.
 *
 * @param spec спецификация метода.
 * @returns endpoint (опционально) и method.
 */
function parseReadMethod(spec: string): { endpoint?: string; method: string } {
    const dot = spec.lastIndexOf('.')
    if (dot === -1) return { method: spec }
    return { endpoint: spec.slice(0, dot), method: spec.slice(dot + 1) }
}

/**
 * Мержит атрибуты документа и отбрасывает пустой результат.
 *
 * @param base `metaConfig.document`.
 * @param extra `document` из результата метода.
 * @returns объект или `undefined`, если атрибутов нет.
 */
function mergeDocument(base?: PageDocument, extra?: PageDocument): PageDocument | undefined {
    const merged = mergeDocumentAttributes(base, extra)
    if (Object.keys(merged.html).length === 0 && Object.keys(merged.body).length === 0) return undefined
    return merged
}

/**
 * Резолвит meta для маршрута.
 *
 * 1. `readMethod` → `Service.call(method, url)`.
 * 2. Иначе `getMetaCallback` → `fn(metaConfig)`.
 * 3. Мерж со статикой: `meta` конкатенируется, `microdata` — shallow merge,
 *    `document` — страница поверх `client.document` (мерж делает `buildHead`),
 *    `head` — глобальный `client.head` → `metaConfig.head` → результат метода
 *    (`links`/`fonts` конкатенируются, `favicon`/`noscript` переопределяются).
 * 4. `title` = `metaConfig.title ?? 'Страница'`.
 *
 * Ошибка метода — `console.warn` + только статика. SSR не падает.
 *
 * @param route маршрут.
 * @param router контекст (path, params, query).
 * @param url полный URL (для readMethod).
 * @param loadModule загрузчик (для getMetaCallback).
 * @param globalHead глобальные дополнения `<head>` (`client.head`).
 * @returns готовая meta.
 */
export async function resolveMeta(
    route: TustenRoute,
    router: TustenRouter,
    url: string,
    loadModule: (spec: string) => Promise<unknown>,
    globalHead?: PageHead,
): Promise<PageMeta> {
    const cfg: MetaConfig = route.metaConfig ?? {}
    const staticMeta: MetaTag[] = cfg.meta ?? []
    const staticMicrodata = cfg.microdata ?? {}
    const title = cfg.title ?? DEFAULT_TITLE

    let fromMethod: MetaResult = {}

    if (cfg.readMethod) {
        const { endpoint, method } = parseReadMethod(cfg.readMethod)
        try {
            const svc = new Service({ endpoint, cache: cfg.cache })
            const data = await svc.call<unknown, MetaResult>(method, url)
            fromMethod = data ?? {}
        } catch (err) {
            console.warn(`[tusten] readMethod "${cfg.readMethod}" failed for route "${route.id}":`, err)
        }
    } else if (cfg.getMetaCallback) {
        try {
            const fn = (await loadModule(cfg.getMetaCallback)) as ((c: MetaConfig) => Promise<MetaResult>) | undefined
            if (typeof fn !== 'function') {
                throw new TustenError(`getMetaCallback "${cfg.getMetaCallback}" is not a function`)
            }
            fromMethod = (await fn(cfg)) ?? {}
        } catch (err) {
            console.warn(`[tusten] getMetaCallback "${cfg.getMetaCallback}" failed for route "${route.id}":`, err)
        }
    }

    const document = mergeDocument(cfg.document, fromMethod.document)
    const head = mergePageHead(globalHead, cfg.head, fromMethod.head)

    return {
        title: fromMethod.title ?? title,
        meta: [...staticMeta, ...(fromMethod.meta ?? [])],
        microdata: { ...staticMicrodata, ...(fromMethod.microdata ?? {}) },
        ...(document ? { document } : {}),
        ...(head ? { head } : {}),
    }
}
