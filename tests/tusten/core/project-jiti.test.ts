import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJitiForFile, createProjectJiti, createSideJiti } from '../../../packages/tusten/src/utils/project-jiti'

/** Временный корень тестов. */
let tmpRoot: string

beforeAll(async () => {
    tmpRoot = await mkdtemp(join(tmpdir(), 'tusten-project-jiti-'))
})

afterAll(async () => {
    await rm(tmpRoot, { recursive: true, force: true })
})

describe('createProjectJiti', () => {
    it('резолвит compilerOptions.paths из tsconfig проекта', async () => {
        const dir = join(tmpRoot, 'aliased')
        await mkdir(join(dir, 'server'), { recursive: true })
        await writeFile(
            join(dir, 'tsconfig.json'),
            JSON.stringify({ compilerOptions: { paths: { '@server/*': ['./server/*'] } } }),
        )
        await writeFile(join(dir, 'server/greeting.ts'), `export const greeting = 'ok'\n`)
        await writeFile(
            join(dir, 'server/entry.ts'),
            `import { greeting } from '@server/greeting'\nexport default greeting\n`,
        )

        const jiti = createProjectJiti(dir)
        const mod = (await jiti.import(join(dir, 'server/entry.ts'))) as { default: string }

        expect(mod.default).toBe('ok')
    })

    it('без tsconfig — загружает модуль по относительному пути', async () => {
        const dir = join(tmpRoot, 'plain')
        await mkdir(join(dir, 'server'), { recursive: true })
        await writeFile(join(dir, 'server/util.ts'), `export const value = 42\n`)
        await writeFile(join(dir, 'server/entry.ts'), `import { value } from './util'\nexport default value\n`)

        const jiti = createProjectJiti(dir)
        const mod = (await jiti.import(join(dir, 'server/entry.ts'))) as { default: number }

        expect(mod.default).toBe(42)
    })

    it('переопределяет опции вызывающего кода', async () => {
        const dir = join(tmpRoot, 'options')
        await mkdir(dir, { recursive: true })
        await writeFile(join(dir, 'value.ts'), `export default 'named'\nexport const named = 'named-exports'\n`)

        const jiti = createProjectJiti(dir, { interopDefault: false })
        const mod = (await jiti.import(join(dir, 'value.ts'))) as Record<string, unknown>

        expect(mod.named).toBe('named-exports')
    })
})

describe('createSideJiti', () => {
    it('выбирает конфиг клиентской стороны, а не корневой', async () => {
        const dir = join(tmpRoot, 'side-client')
        await mkdir(join(dir, 'client/User'), { recursive: true })
        await mkdir(join(dir, 'client/HomePage'), { recursive: true })
        await mkdir(join(dir, 'server/users'), { recursive: true })
        await writeFile(
            join(dir, 'tsconfig.json'),
            JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '*': ['./server/*'] } } }),
        )
        await writeFile(join(dir, 'client/tsconfig.json'), JSON.stringify({ compilerOptions: { baseUrl: '.' } }))
        await writeFile(join(dir, 'client/User/u.ts'), `export default 'client-user'\n`)
        await writeFile(join(dir, 'server/users/s.ts'), `export default 'server-users'\n`)
        await writeFile(join(dir, 'client/HomePage/x.ts'), `import u from 'User/u'\nexport default u\n`)
        await writeFile(join(dir, 'client/HomePage/y.ts'), `import s from 'users/s'\nexport default s\n`)

        const jiti = createSideJiti(dir, join(dir, 'client'))

        const clientMod = (await jiti.import(join(dir, 'client/HomePage/x.ts'))) as { default: string }
        expect(clientMod.default).toBe('client-user')

        // `server/` не виден клиентской стороне: корневой конфиг не участвует.
        await expect(jiti.import(join(dir, 'client/HomePage/y.ts'))).rejects.toThrow(/Cannot find module/)
    })

    it('выбирает конфиг серверной стороны: клиентский bare-импорт не резолвится', async () => {
        const dir = join(tmpRoot, 'side-server')
        await mkdir(join(dir, 'client/User'), { recursive: true })
        await mkdir(join(dir, 'server/users'), { recursive: true })
        await writeFile(
            join(dir, 'tsconfig.json'),
            JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '*': ['./client/*'] } } }),
        )
        await writeFile(join(dir, 'server/tsconfig.json'), JSON.stringify({ compilerOptions: { baseUrl: '.' } }))
        await writeFile(join(dir, 'client/User/u.ts'), `export default 'client-user'\n`)
        await writeFile(join(dir, 'server/users/s.ts'), `export default 'server-users'\n`)
        await writeFile(join(dir, 'server/entry.ts'), `import s from 'users/s'\nexport default s\n`)
        await writeFile(join(dir, 'server/entry-client.ts'), `import u from 'User/u'\nexport default u\n`)

        const jiti = createSideJiti(dir, join(dir, 'server'))

        const serverMod = (await jiti.import(join(dir, 'server/entry.ts'))) as { default: string }
        expect(serverMod.default).toBe('server-users')

        await expect(jiti.import(join(dir, 'server/entry-client.ts'))).rejects.toThrow(/Cannot find module/)
    })

    it('без конфига стороны использует корневой tsconfig (старое поведение)', async () => {
        const dir = join(tmpRoot, 'side-fallback')
        await mkdir(join(dir, 'server/users'), { recursive: true })
        await writeFile(
            join(dir, 'tsconfig.json'),
            JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '*': ['./server/*'] } } }),
        )
        await writeFile(join(dir, 'server/entry.ts'), `import { value } from 'users/s'\nexport default value\n`)
        await writeFile(join(dir, 'server/users/s.ts'), `export const value = 'from-root-tsconfig'\n`)

        const jiti = createSideJiti(dir, join(dir, 'server'))
        const mod = (await jiti.import(join(dir, 'server/entry.ts'))) as { default: string }

        expect(mod.default).toBe('from-root-tsconfig')
    })
})

describe('createJitiForFile', () => {
    it('выбирает ближайший tsconfig к загружаемому файлу', async () => {
        const dir = join(tmpRoot, 'file-nearest')
        await mkdir(join(dir, 'server/nested'), { recursive: true })
        await writeFile(
            join(dir, 'tsconfig.json'),
            JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '*': ['./server/*'] } } }),
        )
        await writeFile(join(dir, 'server/nested/tsconfig.json'), JSON.stringify({ compilerOptions: { baseUrl: '.' } }))
        await writeFile(join(dir, 'server/nested/local.ts'), `export default 'nested-local'\n`)
        await writeFile(join(dir, 'server/nested/entry.ts'), `import local from 'local'\nexport default local\n`)

        const jiti = createJitiForFile(dir, join(dir, 'server/nested/entry.ts'))
        const mod = (await jiti.import(join(dir, 'server/nested/entry.ts'))) as { default: string }

        expect(mod.default).toBe('nested-local')
    })
})
