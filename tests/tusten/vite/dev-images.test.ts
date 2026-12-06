import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveImageSource } from '../../../packages/tusten/src/vite/dev-images'

/** Корни dev-сервера. */
let projectDir: string
let publicDir: string

beforeAll(async () => {
    const root = await mkdtemp(join(tmpdir(), 'tusten-dev-images-'))
    projectDir = join(root, 'project')
    publicDir = join(projectDir, 'public')
    await mkdir(join(publicDir, 'images'), { recursive: true })
    await mkdir(join(projectDir, 'client'), { recursive: true })
    await writeFile(join(publicDir, 'images', 'cover.jpg'), 'public')
    await writeFile(join(projectDir, 'client', 'imported.png'), 'imported')
    await writeFile(join(publicDir, 'upper.JPG'), 'upper')
})

afterAll(async () => {
    await rm(projectDir, { recursive: true, force: true })
})

describe('resolveImageSource', () => {
    it('находит исходник в public по варианту avif', async () => {
        const source = await resolveImageSource('/images/cover-w640.avif', [publicDir, projectDir], '.avif')
        expect(source).toBe(join(publicDir, 'images', 'cover.jpg'))
    })

    it('находит импортированный ассет в корне проекта', async () => {
        const source = await resolveImageSource('/client/imported-w320.webp', [publicDir, projectDir], '.webp')
        expect(source).toBe(join(projectDir, 'client', 'imported.png'))
    })

    it('не учитывает регистр расширения', async () => {
        const source = await resolveImageSource('/upper-w320.png', [publicDir], '.png')
        expect(source?.toLowerCase()).toBe(join(publicDir, 'upper.jpg').toLowerCase())
    })

    it('не выходит за пределы корня', async () => {
        expect(await resolveImageSource('/../secret-w320.avif', [projectDir], '.avif')).toBeNull()
    })

    it('возвращает null для обычного файла и отсутствующего исходника', async () => {
        expect(await resolveImageSource('/images/cover.jpg', [publicDir], '.jpg')).toBeNull()
        expect(await resolveImageSource('/images/missing-w320.avif', [publicDir], '.avif')).toBeNull()
    })
})
