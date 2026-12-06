import type { ResolvedImagesConfig, TustenImageOutputFormat } from '../types'

/** Ширины вариантов по умолчанию: покрывают телефоны, планшеты и десктоп. */
export const DEFAULT_IMAGE_WIDTHS: readonly number[] = [320, 640, 960, 1280, 1920]

/** Дополнительные форматы по умолчанию: avif + webp, оригинал идёт fallback'ом. */
export const DEFAULT_IMAGE_FORMATS: readonly TustenImageOutputFormat[] = ['avif', 'webp']

/** Качество сжатия вариантов по умолчанию (1–100). */
export const DEFAULT_IMAGE_QUALITY = 75

/** Расширения raster-изображений, которые имеет смысл ресайзить. */
export const IMAGE_SOURCE_EXTENSIONS: readonly string[] = ['.jpg', '.jpeg', '.png', '.webp', '.avif']

/** Формат исходника. SVG/GIF не ресайзятся: вектор и анимация теряют смысл. */
export type TustenImageSourceFormat = 'jpeg' | 'png' | 'webp' | 'avif'

/** Разобранный URL варианта (`/photo-w640.avif`). */
export interface ImageVariantRequest {
    /** Путь без суффикса варианта и расширения (`/photo`). */
    base: string
    /** Ширина варианта. */
    width: number
    /** `original` — fallback в формате исходника, иначе конвертация. */
    format: TustenImageOutputFormat | 'original'
    /** Расширение с точкой (`.jpg`, `.avif`) из URL. */
    ext: string
}

/** Ключ глобального хранилища конфигурации изображений. */
const IMAGES_GLOBAL_KEY = '__TUSTEN_IMAGES__'

/**
 * Записывает конфигурацию изображений в `globalThis`.
 *
 * `globalThis`, а не модульная переменная: SSR-бандл и клиент могут содержать
 * два инстанса `@tusten/core`, и только глобальное хранилище у них общее.
 * Вызывается client-entry и `createServer` до первого рендера.
 *
 * @param config нормализованная конфигурация или `null` (оптимизация выключена).
 */
export function configureImages(config: ResolvedImagesConfig | null | undefined): void {
    const value = config
        ? {
              widths: [...config.widths],
              formats: [...config.formats],
              quality: config.quality,
          }
        : null
    ;(globalThis as Record<string, unknown>)[IMAGES_GLOBAL_KEY] = value
}

/**
 * Возвращает конфигурацию изображений, записанную entry-модулем.
 *
 * @returns нормализованная конфигурация или `null`, если оптимизация выключена.
 */
export function getImagesConfig(): ResolvedImagesConfig | null {
    const value = (globalThis as Record<string, unknown>)[IMAGES_GLOBAL_KEY] as ResolvedImagesConfig | null | undefined
    return value ?? null
}

/**
 * Определяет формат исходника по расширению.
 *
 * @param ext расширение с точкой или без.
 * @returns формат или `null` для SVG/GIF/неизвестных файлов.
 */
export function imageSourceFormat(ext: string): TustenImageSourceFormat | null {
    switch (ext.toLowerCase()) {
        case '.jpg':
        case '.jpeg':
            return 'jpeg'
        case '.png':
            return 'png'
        case '.webp':
            return 'webp'
        case '.avif':
            return 'avif'
        default:
            return null
    }
}

/**
 * MIME-тип для формата варианта.
 *
 * @param format формат.
 * @returns MIME-тип.
 */
export function imageMimeType(format: TustenImageSourceFormat): string {
    switch (format) {
        case 'jpeg':
            return 'image/jpeg'
        case 'png':
            return 'image/png'
        case 'webp':
            return 'image/webp'
        case 'avif':
            return 'image/avif'
    }
}

/**
 * Проверяет, можно ли строить варианты для `src`.
 *
 * Только внутренний path-absolute URL с raster-расширением: внешние домены,
 * data-URL, SVG и бесрасширенные эндпоинты (`/image?id=1`) не трогаем.
 *
 * @param src значение `src`.
 * @returns `true`, если для URL есть смысл генерировать srcset.
 */
export function isOptimizableImageSrc(src: string): boolean {
    if (!src.startsWith('/') || src.startsWith('//')) return false
    const path = splitSrc(src).path
    const dot = path.lastIndexOf('.')
    if (dot === -1) return false
    // Точка в query/hash не должна приниматься за расширение.
    return imageSourceFormat(path.slice(dot)) !== null
}

/**
 * Строит URL варианта рядом с исходником.
 *
 * `/photo.jpg` + 640 + `webp` → `/photo-w640.webp`; query/hash сохраняются.
 * Для `original` расширение исходника не меняется (`.jpeg` остаётся `.jpeg`).
 *
 * @param src исходный URL.
 * @param width ширина варианта.
 * @param format формат варианта или `original`.
 * @returns URL или `null`, если исходник не оптимизируется.
 */
export function imageVariantUrl(
    src: string,
    width: number,
    format: TustenImageOutputFormat | 'original',
): string | null {
    if (!isOptimizableImageSrc(src)) return null
    const { path, suffix } = splitSrc(src)
    const dot = path.lastIndexOf('.')
    const ext = path.slice(dot)
    const outExt = format === 'original' ? ext : `.${format}`
    return `${path.slice(0, dot)}-w${width}${outExt}${suffix}`
}

/**
 * Разбирает путь запроса варианта.
 *
 * @param pathname pathname без query.
 * @returns разобранный вариант или `null`, если это обычный файл.
 */
export function parseImageVariantPath(pathname: string): ImageVariantRequest | null {
    const match = /^(.*)-w(\d+)\.(avif|webp|jpe?g|png)$/i.exec(pathname)
    if (!match) return null
    const [, base, rawWidth, rawExt] = match
    if (!base || !base.startsWith('/')) return null
    const width = Number(rawWidth)
    if (!Number.isSafeInteger(width) || width <= 0) return null
    const ext = `.${rawExt.toLowerCase()}`
    const sourceFormat = imageSourceFormat(ext)
    if (!sourceFormat) return null
    const format: TustenImageOutputFormat | 'original' =
        sourceFormat === 'avif' || sourceFormat === 'webp' ? sourceFormat : 'original'
    return { base, width, format, ext }
}

/**
 * Делит URL на путь и query/hash.
 *
 * @param src URL.
 * @returns путь и суффикс.
 */
function splitSrc(src: string): { path: string; suffix: string } {
    const index = src.search(/[?#]/)
    return index === -1 ? { path: src, suffix: '' } : { path: src.slice(0, index), suffix: src.slice(index) }
}
