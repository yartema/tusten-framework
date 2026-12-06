import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TustenError } from '../../../packages/tusten/src/core/errors'
import { assertServerBoundary } from '../../../packages/tusten/src/utils/side-boundary'

/** Временный корень тестов. */
let tmpRoot: string

beforeAll(async () => {
    tmpRoot = await mkdtemp(join(tmpdir(), 'tusten-side-boundary-'))
})

afterAll(async () => {
    await rm(tmpRoot, { recursive: true, force: true })
})

/**
 * Создаёт проект с side-tsconfig и серверным файлом.
 *
 * @param name имя подкаталога.
 * @param serverSource исходник `server/entry.ts`.
 * @param withSideConfig создавать ли side-tsconfig.
 * @returns корень проекта.
 */
async function makeProject(name: string, serverSource: string, withSideConfig = true): Promise<string> {
    const dir = join(tmpRoot, name)
    await mkdir(join(dir, 'client'), { recursive: true })
    await mkdir(join(dir, 'server'), { recursive: true })
    await mkdir(join(dir, 'shared'), { recursive: true })
    await writeFile(join(dir, 'client/View.tsx'), `export const View = 'view'\n`)
    await writeFile(join(dir, 'shared/app.ts'), `export const app = 'app'\n`)
    await writeFile(join(dir, 'server/entry.ts'), serverSource)
    if (withSideConfig) {
        await writeFile(join(dir, 'client/tsconfig.json'), '{"compilerOptions":{"baseUrl":"."}}')
        await writeFile(join(dir, 'server/tsconfig.json'), '{"compilerOptions":{"baseUrl":"."}}')
    }
    return dir
}

describe('assertServerBoundary', () => {
    it('запрещает относительный импорт клиентского модуля из сервера', async () => {
        const dir = await makeProject('relative', `import { View } from '../client/View'\nexport default View\n`)
        await expect(
            assertServerBoundary({ projectDir: dir, clientDir: join(dir, 'client'), serverDir: join(dir, 'server') }),
        ).rejects.toThrow(TustenError)
    })

    it('запрещает import type через границу', async () => {
        const dir = await makeProject('type-only', `import type { X } from '../client/types'\nexport type Y = X\n`)
        await expect(
            assertServerBoundary({ projectDir: dir, clientDir: join(dir, 'client'), serverDir: join(dir, 'server') }),
        ).rejects.toThrow(TustenError)
    })

    it('запрещает динамический import и require', async () => {
        const dynamic = await makeProject('dynamic', `export const load = () => import('../client/View')\n`)
        await expect(
            assertServerBoundary({
                projectDir: dynamic,
                clientDir: join(dynamic, 'client'),
                serverDir: join(dynamic, 'server'),
            }),
        ).rejects.toThrow(TustenError)

        const required = await makeProject('require', `export const view = require('../client/View')\n`)
        await expect(
            assertServerBoundary({
                projectDir: required,
                clientDir: join(required, 'client'),
                serverDir: join(required, 'server'),
            }),
        ).rejects.toThrow(TustenError)
    })

    it('пропускает shared/ и bare-импорты', async () => {
        const dir = await makeProject(
            'allowed',
            `import { app } from '../shared/app'\nimport { other } from 'shared/app'\nexport const value = app + other\n`,
        )
        await expect(
            assertServerBoundary({ projectDir: dir, clientDir: join(dir, 'client'), serverDir: join(dir, 'server') }),
        ).resolves.toBeUndefined()
    })

    it('игнорирует импорты в комментариях', async () => {
        const dir = await makeProject(
            'comments',
            `// import { View } from '../client/View'\n/* import { X } from '../client/x' */\nexport const ok = 1\n`,
        )
        await expect(
            assertServerBoundary({ projectDir: dir, clientDir: join(dir, 'client'), serverDir: join(dir, 'server') }),
        ).resolves.toBeUndefined()
    })

    it('старые проекты без side-tsconfig не ломаются', async () => {
        const dir = await makeProject('legacy', `import { View } from '../client/View'\nexport default View\n`, false)
        await expect(
            assertServerBoundary({ projectDir: dir, clientDir: join(dir, 'client'), serverDir: join(dir, 'server') }),
        ).resolves.toBeUndefined()
    })

    it('сообщение содержит серверный и клиентский пути', async () => {
        const dir = await makeProject('message', `import { View } from '../client/View'\nexport default View\n`)
        const error = await assertServerBoundary({
            projectDir: dir,
            clientDir: join(dir, 'client'),
            serverDir: join(dir, 'server'),
        }).then(
            () => null,
            (err: unknown) => err as TustenError,
        )

        expect(error).toBeInstanceOf(TustenError)
        expect(error?.message).toContain('server/entry.ts')
        expect(error?.message).toContain('client/View')
        expect(error?.message).toContain('shared/')
    })
})
