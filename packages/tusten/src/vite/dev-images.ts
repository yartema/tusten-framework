import { promises as fs } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Sharp } from 'sharp'
import {
    IMAGE_SOURCE_EXTENSIONS,
    imageMimeType,
    imageSourceFormat,
    parseImageVariantPath,
    type TustenImageSourceFormat,
} from '../core/images'
import type { ResolvedImagesConfig, TustenImageOutputFormat } from '../types'

/** Опции dev-middleware для вариантов изображений. */
export interface DevImageMiddlewareOptions {
    /** Корень проекта: Vite отдаёт импортированные ассеты относительно него. */
    projectDir: string
    /** Каталог `public/` (абсолютный путь) или `null`. */
    publicDir: string | null
    /** Нормализованные настройки оптимизации. */
    config: ResolvedImagesConfig
}

/** Колбэк Connect/Express. */
export type DevImageNext = (error?: unknown) => void

/** Закэшированный вариант. */
interface CachedVariant {
    mtimeMs: number
    data: Buffer
    mimeType: string
}

/** Сколько вариантов держать в памяти dev-сервера. */
const CACHE_LIMIT = 100

/**
 * Создаёт middleware, который генерирует варианты изображений на лету.
 *
 * Перехватывает только URL вида `/photo-w640.avif`; исходник ищется в `public/`
 * и в корне проекта (Vite отдаёт импортированные ассеты оттуда). Если `sharp`
 * не установлен, отдаёт оригинал: `<Image>` не должен ломать dev-страницу.
 *
 * @param options корни проекта и настройки.
 * @returns Connect-middleware.
 */
export function createDevImageMiddleware(
    options: DevImageMiddlewareOptions,
): (req: IncomingMessage, res: ServerResponse, next: DevImageNext) => void {
    const roots = options.publicDir ? [options.publicDir, options.projectDir] : [options.projectDir]
    const cache = new Map<string, CachedVariant>()
    let sharpModule: Awaited<ReturnType<typeof loadSharp>> | undefined
    let warnedMissingSharp = false

    /**
     * Загружает `sharp` один раз; `null` — пакет не установлен.
     *
     * @returns модуль или `null`.
     */
    const getSharp = async (): Promise<typeof import('sharp').default | null> => {
        if (sharpModule !== undefined) return sharpModule
        sharpModule = await loadSharp()
        if (!sharpModule && !warnedMissingSharp) {
            warnedMissingSharp = true
            console.warn(
                '[tusten] client.images is enabled, but the optional "sharp" package is not installed. ' +
                    'Serving original images. Install "sharp" to enable optimization.',
            )
        }
        return sharpModule
    }

    /**
     * Обрабатывает запрос варианта.
     *
     * @param req запрос.
     * @param res ответ.
     * @returns `true`, если запрос обработан.
     */
    const handle = async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
        const pathname = getPathname(req.url)
        if (!pathname) return false
        const variant = parseImageVariantPath(pathname)
        if (!variant) return false

        const source = await resolveImageSource(pathname, roots, variant.ext)
        if (!source) return false

        const stat = await fs.stat(source)
        const sourceFormat = imageSourceFormat(path.extname(source))
        if (!sourceFormat) return false

        const sharp = await getSharp()
        if (!sharp) {
            await sendBuffer(req, res, await fs.readFile(source), imageMimeType(sourceFormat))
            return true
        }

        const key = `${source}|${variant.width}|${variant.format}|${options.config.quality}`
        let cached = cache.get(key)
        if (cached && cached.mtimeMs !== stat.mtimeMs) cached = undefined

        if (!cached) {
            const data = await renderVariant(sharp, source, variant.width, variant.format, variant.ext, options.config)
            cached = {
                mtimeMs: stat.mtimeMs,
                data,
                mimeType: variantMimeType(variant.format, variant.ext),
            }
            if (cache.size >= CACHE_LIMIT) {
                const oldest = cache.keys().next().value
                if (oldest !== undefined) cache.delete(oldest)
            }
            cache.set(key, cached)
        }

        await sendBuffer(req, res, cached.data, cached.mimeType)
        return true
    }

    return (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            next()
            return
        }
        void handle(req, res)
            .then((handled) => {
                if (!handled) next()
            })
            .catch((error: unknown) => {
                // Битая картинка не должна валить dev-сервер: отдаём 500 с текстом,
                // Vite-клиент покажет понятную ошибку в консоли.
                res.statusCode = 500
                res.setHeader('Content-Type', 'text/plain; charset=utf-8')
                res.end(`tusten image error: ${error instanceof Error ? error.message : String(error)}`)
            })
    }
}

/**
 * Ищет исходник варианта в разрешённых корнях.
 *
 * @param pathname pathname варианта (`/photo-w640.avif`).
 * @param roots абсолютные корни (public и проект).
 * @param preferredExt расширение из URL — пробуем первым.
 * @returns абсолютный путь к исходнику или `null`.
 */
export async function resolveImageSource(
    pathname: string,
    roots: string[],
    preferredExt?: string,
): Promise<string | null> {
    let decoded: string
    try {
        decoded = decodeURIComponent(pathname)
    } catch {
        return null
    }
    const variant = parseImageVariantPath(decoded)
    if (!variant) return null

    const ext = preferredExt?.toLowerCase()
    const extensions = ext ? [...new Set([ext, ...IMAGE_SOURCE_EXTENSIONS])] : IMAGE_SOURCE_EXTENSIONS

    for (const root of roots) {
        const resolvedRoot = path.resolve(root)
        const rel = variant.base.replace(/^\/+/, '')
        const base = path.resolve(resolvedRoot, rel)
        if (base !== resolvedRoot && !base.startsWith(resolvedRoot + path.sep)) continue

        for (const candidateExt of extensions) {
            const found = await findCaseInsensitive(base + candidateExt)
            if (found) return found
        }
    }
    return null
}

/**
 * Ищет файл без учёта регистра расширения.
 *
 * @param target абсолютный путь.
 * @returns реальный путь или `null`.
 */
async function findCaseInsensitive(target: string): Promise<string | null> {
    try {
        const stat = await fs.stat(target)
        if (stat.isFile()) return target
    } catch {
        // Файла с точным регистром нет — ищем по каталогу.
    }

    const dir = path.dirname(target)
    const name = path.basename(target).toLowerCase()
    try {
        const entries = await fs.readdir(dir)
        const match = entries.find((entry) => entry.toLowerCase() === name)
        return match ? path.join(dir, match) : null
    } catch {
        return null
    }
}

/**
 * Рендерит вариант.
 *
 * @param sharp загруженный sharp.
 * @param source путь к исходнику.
 * @param width ширина.
 * @param format формат или `original`.
 * @param ext расширение оригинального варианта.
 * @param config настройки качества.
 * @returns байты варианта.
 */
async function renderVariant(
    sharp: typeof import('sharp').default,
    source: string,
    width: number,
    format: TustenImageOutputFormat | 'original',
    ext: string,
    config: ResolvedImagesConfig,
): Promise<Buffer> {
    let pipeline: Sharp = sharp(source).rotate().resize({ width, withoutEnlargement: true, fit: 'inside' })
    pipeline = applyFormat(pipeline, format, ext, config.quality)
    return pipeline.toBuffer()
}

/**
 * Применяет выходной формат к pipeline.
 *
 * @param pipeline sharp-pipeline.
 * @param format `original` или целевой формат.
 * @param ext расширение оригинального варианта.
 * @param quality качество сжатия.
 * @returns pipeline.
 */
function applyFormat(
    pipeline: Sharp,
    format: TustenImageOutputFormat | 'original',
    ext: string,
    quality: number,
): Sharp {
    if (format === 'avif') return pipeline.avif({ quality })
    if (format === 'webp') return pipeline.webp({ quality })

    switch (imageSourceFormat(ext)) {
        case 'png':
            return pipeline.png()
        case 'webp':
            return pipeline.webp({ quality })
        case 'avif':
            return pipeline.avif({ quality })
        default:
            return pipeline.jpeg({ quality, mozjpeg: true })
    }
}

/**
 * MIME-тип варианта по URL.
 *
 * @param format формат варианта.
 * @param ext расширение оригинального варианта.
 * @returns MIME-тип.
 */
function variantMimeType(format: TustenImageOutputFormat | 'original', ext: string): string {
    const source = imageSourceFormat(ext) ?? 'jpeg'
    if (format === 'avif') return imageMimeType('avif')
    if (format === 'webp') return imageMimeType('webp')
    return imageMimeType(source as TustenImageSourceFormat)
}

/**
 * Отправляет буфер с заголовками dev-кеша.
 *
 * @param req запрос.
 * @param res ответ.
 * @param data тело.
 * @param mimeType тип.
 */
async function sendBuffer(req: IncomingMessage, res: ServerResponse, data: Buffer, mimeType: string): Promise<void> {
    res.statusCode = 200
    res.setHeader('Content-Type', mimeType)
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Content-Length', String(data.byteLength))
    if (req.method === 'HEAD') {
        res.end()
        return
    }
    res.end(data)
}

/**
 * Достаёт pathname из `req.url`.
 *
 * @param url URL запроса.
 * @returns pathname или `null`.
 */
function getPathname(url: string | undefined): string | null {
    if (!url) return null
    try {
        return new URL(url, 'http://localhost').pathname
    } catch {
        return null
    }
}

/**
 * Загружает `sharp`, не роняя dev-сервер, если пакет не установлен.
 *
 * @returns модуль или `null`.
 */
async function loadSharp(): Promise<typeof import('sharp').default | null> {
    try {
        return (await import('sharp')).default
    } catch {
        return null
    }
}
