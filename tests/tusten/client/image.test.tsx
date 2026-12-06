// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { Image } from '../../../packages/tusten/src/client/Image'
import { configureImages } from '../../../packages/tusten/src/core/images'

/**
 * Включает оптимизацию для теста.
 */
function enableImages(): void {
    configureImages({ widths: [320, 640, 1280], formats: ['avif', 'webp'], quality: 75 })
}

describe('<Image>', () => {
    afterEach(() => {
        cleanup()
        configureImages(null)
    })

    it('без оптимизации — обычный <img> с размерами и lazy', () => {
        const { container } = render(<Image src="/photo.jpg" alt="Фото" width={1600} height={900} />)
        const img = container.querySelector('img')!
        expect(container.querySelector('picture')).toBeNull()
        expect(img.getAttribute('src')).toBe('/photo.jpg')
        expect(img.getAttribute('alt')).toBe('Фото')
        expect(img.getAttribute('width')).toBe('1600')
        expect(img.getAttribute('height')).toBe('900')
        expect(img.getAttribute('loading')).toBe('lazy')
        expect(img.getAttribute('decoding')).toBe('async')
        expect(img.hasAttribute('srcset')).toBe(false)
    })

    it('priority — eager и fetchpriority=high', () => {
        const { container } = render(
            <Image src="/photo.jpg" alt="LCP" width={1600} height={900} priority sizes="100vw" />,
        )
        const img = container.querySelector('img')!
        expect(img.getAttribute('loading')).toBe('eager')
        expect(img.getAttribute('fetchpriority')).toBe('high')
        expect(img.getAttribute('sizes')).toBe('100vw')
    })

    it('с оптимизацией — <picture> с avif/webp и srcset', () => {
        enableImages()
        const { container } = render(
            <Image src="/photo.jpg" alt="Фото" width={1600} height={900} sizes="(min-width: 800px) 50vw, 100vw" />,
        )
        const picture = container.querySelector('picture')!
        expect(picture).not.toBeNull()

        const sources = Array.from(picture.querySelectorAll('source'))
        expect(sources.map((source) => source.getAttribute('type'))).toEqual(['image/avif', 'image/webp'])
        expect(sources[0].getAttribute('srcset')).toBe(
            '/photo-w320.avif 320w, /photo-w640.avif 640w, /photo-w1280.avif 1280w',
        )
        expect(sources[0].getAttribute('sizes')).toBe('(min-width: 800px) 50vw, 100vw')

        const img = picture.querySelector('img')!
        expect(img.getAttribute('srcset')).toBe(
            '/photo-w320.jpg 320w, /photo-w640.jpg 640w, /photo-w1280.jpg 1280w, /photo.jpg 1600w',
        )
    })

    it('исходный webp не дублируется в <source>', () => {
        enableImages()
        const { container } = render(<Image src="/photo.webp" alt="Фото" width={1600} height={900} />)
        const sources = Array.from(container.querySelectorAll('source'))
        expect(sources.map((source) => source.getAttribute('type'))).toEqual(['image/avif'])
        expect(container.querySelector('img')!.getAttribute('srcset')).toContain('/photo-w320.webp 320w')
    })

    it('ширины больше исходной не добавляются', () => {
        enableImages()
        const { container } = render(<Image src="/photo.jpg" alt="Фото" width={400} height={300} />)
        const sources = Array.from(container.querySelectorAll('source'))
        expect(sources[0].getAttribute('srcset')).toBe('/photo-w320.avif 320w')
        expect(sources[0].getAttribute('srcset')).not.toContain('640')
    })

    it('маленькая картинка без вариантов — обычный <img>', () => {
        enableImages()
        const { container } = render(<Image src="/icon.png" alt="Иконка" width={200} height={200} />)
        expect(container.querySelector('picture')).toBeNull()
        expect(container.querySelector('img')!.hasAttribute('srcset')).toBe(false)
    })

    it('SVG, внешний URL и путь без расширения не оптимизируются', () => {
        enableImages()
        for (const src of ['/logo.svg', 'https://example.com/photo.jpg', '/image?id=1']) {
            const { container, unmount } = render(<Image src={src} alt="" width={1600} height={900} />)
            expect(container.querySelector('picture')).toBeNull()
            unmount()
        }
    })

    it('передаёт className и style', () => {
        const { container } = render(
            <Image src="/photo.jpg" alt="" width={800} height={600} className="cover" style={{ borderRadius: 8 }} />,
        )
        const img = container.querySelector('img')!
        expect(img.className).toBe('cover')
        expect(img.style.borderRadius).toBe('8px')
    })
})
