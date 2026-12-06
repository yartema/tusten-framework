import { afterEach, describe, expect, it } from 'vitest'
import {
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
} from '../../../packages/tusten/src/core/images'

describe('core/images', () => {
    afterEach(() => {
        configureImages(null)
    })

    it('дефолты', () => {
        expect(DEFAULT_IMAGE_WIDTHS).toEqual([320, 640, 960, 1280, 1920])
        expect(DEFAULT_IMAGE_FORMATS).toEqual(['avif', 'webp'])
        expect(DEFAULT_IMAGE_QUALITY).toBe(75)
    })

    describe('imageSourceFormat / imageMimeType', () => {
        it.each([
            ['.jpg', 'jpeg', 'image/jpeg'],
            ['.JPEG', 'jpeg', 'image/jpeg'],
            ['.png', 'png', 'image/png'],
            ['.webp', 'webp', 'image/webp'],
            ['.avif', 'avif', 'image/avif'],
        ])('%s → %s', (ext, format, mime) => {
            expect(imageSourceFormat(ext)).toBe(format)
            expect(imageMimeType(format as 'jpeg' | 'png' | 'webp' | 'avif')).toBe(mime)
        })

        it.each(['.svg', '.gif', '', '.txt'])('%s не оптимизируется', (ext) => {
            expect(imageSourceFormat(ext)).toBeNull()
        })
    })

    describe('isOptimizableImageSrc', () => {
        it.each(['/photo.jpg', '/a/b/photo.WEBP', '/photo.png?v=1', '/photo.avif#x'])('%s — да', (src) => {
            expect(isOptimizableImageSrc(src)).toBe(true)
        })

        it.each([
            'https://example.com/photo.jpg',
            '//cdn.example.com/photo.jpg',
            'photo.jpg',
            '/photo.svg',
            '/photo.gif',
            '/image?id=1',
            'data:image/png;base64,abc',
        ])('%s — нет', (src) => {
            expect(isOptimizableImageSrc(src)).toBe(false)
        })
    })

    describe('imageVariantUrl', () => {
        it('добавляет суффикс и формат', () => {
            expect(imageVariantUrl('/photo.jpg', 640, 'webp')).toBe('/photo-w640.webp')
            expect(imageVariantUrl('/a/b/photo.jpeg', 320, 'avif')).toBe('/a/b/photo-w320.avif')
        })

        it('сохраняет оригинальное расширение для fallback', () => {
            expect(imageVariantUrl('/photo.jpeg', 640, 'original')).toBe('/photo-w640.jpeg')
            expect(imageVariantUrl('/photo.PNG', 640, 'original')).toBe('/photo-w640.PNG')
        })

        it('сохраняет query и hash', () => {
            expect(imageVariantUrl('/photo.jpg?v=2', 640, 'webp')).toBe('/photo-w640.webp?v=2')
            expect(imageVariantUrl('/photo.jpg#hero', 640, 'avif')).toBe('/photo-w640.avif#hero')
        })

        it('возвращает null для неоптимизируемых URL', () => {
            expect(imageVariantUrl('/photo.svg', 640, 'webp')).toBeNull()
            expect(imageVariantUrl('https://x.test/photo.jpg', 640, 'webp')).toBeNull()
        })
    })

    describe('parseImageVariantPath', () => {
        it('разбирает avif/webp', () => {
            expect(parseImageVariantPath('/photo-w640.avif')).toEqual({
                base: '/photo',
                width: 640,
                format: 'avif',
                ext: '.avif',
            })
            expect(parseImageVariantPath('/a/photo-w320.WEBP')).toEqual({
                base: '/a/photo',
                width: 320,
                format: 'webp',
                ext: '.webp',
            })
        })

        it('jpg/png считает fallback-форматом', () => {
            expect(parseImageVariantPath('/photo-w960.jpg')).toEqual({
                base: '/photo',
                width: 960,
                format: 'original',
                ext: '.jpg',
            })
            expect(parseImageVariantPath('/photo-w960.png')?.format).toBe('original')
        })

        it.each(['/photo.jpg', '/photo-w0.jpg', '/photo-wabc.jpg', 'photo-w640.avif', '/photo-w640.gif'])(
            '%s — не вариант',
            (pathname) => {
                expect(parseImageVariantPath(pathname)).toBeNull()
            },
        )
    })

    describe('configureImages / getImagesConfig', () => {
        it('по умолчанию выключено', () => {
            expect(getImagesConfig()).toBeNull()
        })

        it('сохраняет копию конфигурации', () => {
            configureImages({ widths: [320, 640], formats: ['webp'], quality: 80 })
            expect(getImagesConfig()).toEqual({ widths: [320, 640], formats: ['webp'], quality: 80 })
        })

        it('null выключает оптимизацию', () => {
            configureImages({ widths: [320], formats: ['avif'], quality: 75 })
            configureImages(null)
            expect(getImagesConfig()).toBeNull()
        })
    })
})
