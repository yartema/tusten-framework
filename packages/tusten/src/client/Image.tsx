import { createElement, type CSSProperties, type ReactNode } from 'react'
import {
    getImagesConfig,
    imageSourceFormat,
    imageVariantUrl,
    isOptimizableImageSrc,
    type TustenImageSourceFormat,
} from '../core/images'
import type { TustenImageOutputFormat } from '../types'

/** Пропсы `<Image>`. */
export interface ImageProps {
    /** URL изображения: внутренний путь (`/images/cover.jpg`) или Vite-ассет. */
    src: string
    /** Альтернативный текст. Для декоративных изображений — пустая строка. */
    alt: string
    /** Ширина исходника (обязательна: резервирует место и предотвращает CLS). */
    width: number
    /** Высота исходника (обязательна: резервирует место и предотвращает CLS). */
    height: number
    /** Подсказка браузеру о размере на странице (`sizes`). */
    sizes?: string
    /** LCP-изображение: `loading="eager"` + `fetchpriority="high"`. */
    priority?: boolean
    /** CSS-класс. */
    className?: string
    /** Inline-стили. */
    style?: CSSProperties
    /** Переопределить `loading` (по умолчанию `lazy`, у `priority` — `eager`). */
    loading?: 'eager' | 'lazy'
    /** Переопределить `decoding` (по умолчанию `async`). */
    decoding?: 'async' | 'sync' | 'auto'
    /** Переопределить `fetchpriority`. */
    fetchPriority?: 'high' | 'low' | 'auto'
}

/**
 * Responsive-изображение с размерами, lazy-загрузкой и вариантами.
 *
 * Без `client.images` в конфиге рендерит обычный `<img>`: `width`/`height`
 * резервируют место, `loading="lazy"` и `decoding="async"` включены по
 * умолчанию. С включённой оптимизацией добавляет `<picture>` с avif/webp
 * источниками и `srcset` из сгенерированных вариантов.
 *
 * @param props пропсы.
 * @returns `<img>` или `<picture>` с `<img>` внутри.
 */
export function Image(props: ImageProps): ReactNode {
    const {
        src,
        alt,
        width,
        height,
        sizes,
        priority,
        className,
        style,
        loading,
        decoding = 'async',
        fetchPriority,
    } = props

    const config = getImagesConfig()
    const sourceFormat = sourceFormatOf(src)
    // Варианты уже исходной ширины не нужны: браузер возьмёт оригинал.
    const widths = config && sourceFormat ? config.widths.filter((value) => value < width) : []

    const imgProps = {
        src,
        alt,
        width,
        height,
        sizes,
        className,
        style,
        loading: loading ?? (priority ? 'eager' : 'lazy'),
        decoding,
        fetchPriority: fetchPriority ?? (priority ? 'high' : undefined),
        srcSet: undefined as string | undefined,
    }

    if (!config || !sourceFormat || widths.length === 0) {
        return createElement('img', imgProps)
    }

    const originalSrcSet = buildSrcSet(src, widths, 'original', width)
    const children: ReactNode[] = config.formats
        .filter((format) => format !== sourceFormat)
        .map((format) =>
            createElement('source', {
                key: format,
                type: `image/${format}`,
                srcSet: buildSrcSet(src, widths, format, width),
                sizes,
            }),
        )

    imgProps.srcSet = originalSrcSet
    children.push(createElement('img', imgProps))
    return createElement('picture', null, ...children)
}

/**
 * Формат исходника по `src`.
 *
 * @param src URL.
 * @returns формат или `null`, если варианты не поддерживаются.
 */
function sourceFormatOf(src: string): TustenImageSourceFormat | null {
    if (!isOptimizableImageSrc(src)) return null
    const path = src.split(/[?#]/, 1)[0]
    return imageSourceFormat(path.slice(path.lastIndexOf('.')))
}

/**
 * Собирает `srcset` для формата.
 *
 * @param src исходный URL.
 * @param widths ширины вариантов.
 * @param format формат варианта или `original`.
 * @param originalWidth ширина оригинала (включается в `original`-набор).
 * @returns значение `srcset` или `undefined`, если вариантов нет.
 */
function buildSrcSet(
    src: string,
    widths: number[],
    format: TustenImageOutputFormat | 'original',
    originalWidth: number,
): string | undefined {
    const entries: string[] = []
    for (const width of widths) {
        const url = imageVariantUrl(src, width, format)
        if (url) entries.push(`${url} ${width}w`)
    }
    if (format === 'original') entries.push(`${src} ${originalWidth}w`)
    return entries.length > 0 ? entries.join(', ') : undefined
}
