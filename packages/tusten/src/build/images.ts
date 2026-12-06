import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Metadata, Sharp } from 'sharp'
import { imageSourceFormat } from '../core/images'
import { TustenError } from '../core/errors'
import type { ResolvedImagesConfig, TustenImageOutputFormat } from '../types'

/** Результат оптимизации изображений. */
export interface OptimizeImagesResult {
    /** Была ли включена оптимизация (`client.images`). */
    enabled: boolean
    /** Сколько исходников просмотрено. */
    scanned: number
    /** Сколько вариантов записано. */
    generated: number
    /** Сколько исходников пропущено (маленькие, SVG/GIF, битые). */
    skipped: number
}

/** Куда писать вариант. */
interface VariantTarget {
    /** Расширение с точкой. Для `original` сохраняется регистр исходника. */
    ext: string
    /** `original` или целевой формат. */
    format: TustenImageOutputFormat | 'original'
}

/** Сколько sharp-операций выполнять параллельно. */
const IMAGE_CONCURRENCY = 4

/**
 * Генерирует responsive-варианты для изображений в собранном `dist/client`.
 *
 * Исходники берутся из `public/` (скопированы Vite) и из `assets/` (эмитятся
 * плагинами). Для каждой ширины из `config.widths`, меньшей исходной, пишутся
 * файлы `-w<width>.<ext>`: fallback в оригинальном формате и avif/webp.
 *
 * @param rootDir каталог `dist/client`.
 * @param config настройки или `null` (оптимизация выключена).
 * @returns статистика.
 * @throws {TustenError} если `client.images` включён, а `sharp` не установлен.
 */
export async function optimizeImages(
    rootDir: string,
    config: ResolvedImagesConfig | null,
): Promise<OptimizeImagesResult> {
    const result: OptimizeImagesResult = { enabled: config !== null, scanned: 0, generated: 0, skipped: 0 }
    if (!config) return result

    const sharp = await loadSharp()
    if (!sharp) {
        throw new TustenError(
            'client.images requires the optional "sharp" package. Install it in your app: pnpm add sharp',
        )
    }

    const files = await collectImages(rootDir)
    result.scanned = files.length

    let index = 0
    /**
     * Берёт следующий файл из очереди.
     *
     * @returns файл или `undefined`, если очередь пуста.
     */
    const next = (): string | undefined => files[index++]

    const worker = async (): Promise<void> => {
        for (let file = next(); file; file = next()) {
            const generated = await optimizeImage(sharp, file, config)
            if (generated === 0) result.skipped++
            else result.generated += generated
        }
    }

    await Promise.all(
        Array.from({ length: Math.min(IMAGE_CONCURRENCY, files.length) }, () => worker()),
    )

    if (result.generated > 0) {
        console.log(`[tusten] images: ${result.generated} variants from ${result.scanned} sources`)
    }
    return result
}

/**
 * Рекурсивно собирает raster-исходники, пропуская уже сгенерированные варианты.
 *
 * @param dir каталог.
 * @returns абсолютные пути.
 */
export async function collectImages(dir: string): Promise<string[]> {
    const files: string[] = []

    /**
     * Обходит каталог.
     *
     * @param current текущий каталог.
     */
    const walk = async (current: string): Promise<void> => {
        const entries = await fs.readdir(current, { withFileTypes: true })
        for (const entry of entries) {
            const absolute = path.join(current, entry.name)
            if (entry.isDirectory()) {
                if (entry.name === '.vite') continue
                await walk(absolute)
                continue
            }
            if (!entry.isFile()) continue
            if (!imageSourceFormat(path.extname(entry.name))) continue
            // Повторная сборка в тот же outDir не должна ресайзить свои же варианты.
            if (/-w\d+\.(avif|webp|jpe?g|png)$/i.test(entry.name)) continue
            files.push(absolute)
        }
    }

    await walk(dir)
    return files
}

/**
 * Генерирует варианты одного исходника.
 *
 * @param sharp загруженный sharp.
 * @param file абсолютный путь.
 * @param config настройки.
 * @returns число записанных вариантов.
 */
async function optimizeImage(
    sharp: typeof import('sharp').default,
    file: string,
    config: ResolvedImagesConfig,
): Promise<number> {
    const rawExt = path.extname(file)
    const sourceFormat = imageSourceFormat(rawExt)
    if (!sourceFormat) return 0

    let metadata: Metadata
    try {
        metadata = await sharp(file).metadata()
    } catch {
        return 0
    }

    const sourceWidth = effectiveWidth(metadata)
    if (!sourceWidth) return 0

    const widths = config.widths.filter((width) => width < sourceWidth)
    if (widths.length === 0) return 0

    const targets: VariantTarget[] = [{ ext: rawExt, format: 'original' }]
    for (const format of config.formats) {
        if (format !== sourceFormat) targets.push({ ext: `.${format}`, format })
    }

    let generated = 0
    for (const width of widths) {
        for (const target of targets) {
            const output = variantPath(file, width, target.ext)
            let pipeline: Sharp = sharp(file)
                .rotate()
                .resize({ width, withoutEnlargement: true, fit: 'inside' })
            pipeline = applyFormat(pipeline, target.format, rawExt, config.quality)
            await pipeline.toFile(output)
            generated++
        }
    }
    return generated
}

/**
 * Ширина изображения после применения EXIF-ориентации.
 *
 * @param metadata метаданные sharp.
 * @returns ширина или `null`.
 */
function effectiveWidth(metadata: Metadata): number | null {
    const width = metadata.width
    const height = metadata.height
    if (!width) return null
    const rotated = metadata.orientation !== undefined && metadata.orientation >= 5 && metadata.orientation <= 8
    return rotated && height ? height : width
}

/**
 * Строит путь варианта рядом с исходником.
 *
 * @param file исходник.
 * @param width ширина.
 * @param ext расширение варианта.
 * @returns путь.
 */
function variantPath(file: string, width: number, ext: string): string {
    return `${file.slice(0, file.length - path.extname(file).length)}-w${width}${ext}`
}

/**
 * Применяет формат к pipeline.
 *
 * @param pipeline sharp-pipeline.
 * @param format `original` или целевой формат.
 * @param sourceExt расширение исходника.
 * @param quality качество.
 * @returns pipeline.
 */
function applyFormat(
    pipeline: Sharp,
    format: TustenImageOutputFormat | 'original',
    sourceExt: string,
    quality: number,
): Sharp {
    if (format === 'avif') return pipeline.avif({ quality })
    if (format === 'webp') return pipeline.webp({ quality })

    const sourceFormat = imageSourceFormat(sourceExt)
    switch (sourceFormat) {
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
 * Загружает опциональный `sharp`.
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
