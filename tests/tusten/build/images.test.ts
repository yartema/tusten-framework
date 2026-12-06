import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { collectImages, optimizeImages } from '../../../packages/tusten/src/build/images'

/** Временный каталог сборки. */
let root: string

beforeAll(async () => {
    // Windows не даёт удалить файл, пока sharp держит его в кэше.
    sharp.cache(false)
    root = await mkdtemp(join(tmpdir(), 'tusten-images-'))
    await mkdir(join(root, 'nested'), { recursive: true })
    await sharp({
        create: { width: 1600, height: 900, channels: 3, background: { r: 30, g: 60, b: 120 } },
    })
        .jpeg()
        .toFile(join(root, 'cover.jpg'))
    await sharp({
        create: { width: 2200, height: 1100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.5 } },
    })
        .png()
        .toFile(join(root, 'nested', 'logo.png'))
    // Не изображение и SVG: обход должен их пропустить.
    await sharp({ create: { width: 64, height: 64, channels: 3, background: 'white' } })
        .png()
        .toFile(join(root, 'small.png'))
    await sharp({ create: { width: 640, height: 480, channels: 3, background: 'red' } })
        .webp()
        .toFile(join(root, 'tiny.webp'))
})

afterAll(async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
        try {
            await rm(root, { recursive: true, force: true })
            return
        } catch (error) {
            if (attempt === 9) throw error
            await new Promise((resolve) => setTimeout(resolve, 100))
        }
    }
})

describe('optimizeImages', () => {
    it('выключенная оптимизация ничего не делает', async () => {
        const result = await optimizeImages(root, null)
        expect(result).toEqual({ enabled: false, scanned: 0, generated: 0, skipped: 0 })
    })

    it('генерирует avif/webp и fallback в исходном формате', async () => {
        const result = await optimizeImages(root, {
            widths: [320, 640, 1280, 1920],
            formats: ['avif', 'webp'],
            quality: 70,
        })

        expect(result.enabled).toBe(true)
        expect(result.generated).toBeGreaterThan(0)

        const files = await readdir(root)
        expect(files).toEqual(expect.arrayContaining(['cover-w320.avif', 'cover-w320.webp', 'cover-w320.jpg']))
        expect(files).toEqual(expect.arrayContaining(['cover-w1280.avif', 'cover-w1280.webp']))
        // 1920 больше исходных 1600 — апскейла быть не должно.
        expect(files).not.toContain('cover-w1920.avif')

        const dims = await sharp(join(root, 'cover-w640.webp')).metadata()
        expect(dims.width).toBe(640)
        expect(dims.height).toBe(360)
        expect(dims.format).toBe('webp')

        const avif = await sharp(join(root, 'cover-w320.avif')).metadata()
        expect(avif.format).toBe('heif')
    })

    it('обрабатывает вложенные каталоги и png', async () => {
        const files = await readdir(join(root, 'nested'))
        expect(files).toEqual(
            expect.arrayContaining(['logo-w320.png', 'logo-w640.webp', 'logo-w1280.avif', 'logo-w1920.png']),
        )
        expect(files).not.toContain('logo-w2560.png')
    })

    it('варианты не генерируются только для исходника уже минимальной ширины', async () => {
        const files = await readdir(root)
        expect(files.some((file) => file.startsWith('small-w'))).toBe(false)
        // tiny.webp 640px: 320 меньше исходной, 640 — уже нет.
        expect(files).toEqual(expect.arrayContaining(['tiny-w320.webp']))
        expect(files).not.toContain('tiny-w640.webp')
    })

    it('повторный обход не ресайзит готовые варианты', async () => {
        const images = await collectImages(root)
        expect(images.some((file) => /-w\d+\./.test(file))).toBe(false)
    })
})
