import { describe, expect, it } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TustenError } from '../../../packages/tusten/src/core/errors'
import { tustenPlugin } from '../../../packages/tusten/src/vite/plugin'
import { assertClientBoundary, type BoundaryOptions } from '../../../packages/tusten/src/vite/boundary'
import type { ResolvedTustenConfig, RouteTree } from '../../../packages/tusten/src/types'

/** Корень «проекта»: файлы не нужны, гард работает со строковыми путями. */
const projectDir = join(tmpdir(), 'tusten-boundary-test')

const options: BoundaryOptions = {
    projectDir,
    clientDir: join(projectDir, 'client'),
    serverDir: join(projectDir, 'server'),
}

/** Клиентский модуль на верхнем уровне `client/`. */
const clientView = join(options.clientDir, 'View.tsx')

/** Клиентский модуль во вложенном каталоге. */
const clientNestedView = join(options.clientDir, 'HomePage', 'View.tsx')

/** Серверный модуль. */
const serverFile = join(options.serverDir, 'x.ts')

describe('assertClientBoundary', () => {
    it('запрещает относительный импорт серверного модуля из клиента', () => {
        expect(() => assertClientBoundary('../server/db', clientView, options)).toThrow(TustenError)
    })

    it('запрещает относительный импорт через несколько уровней', () => {
        expect(() => assertClientBoundary('../../server/db', clientNestedView, options)).toThrow(TustenError)
    })

    it('запрещает корневой путь /server/... из клиента', () => {
        expect(() => assertClientBoundary('/server/db', clientView, options)).toThrow(TustenError)
    })

    it('пропускает shared/ и клиентские относительные пути', () => {
        expect(() => assertClientBoundary('../shared/app', clientNestedView, options)).not.toThrow()
        expect(() => assertClientBoundary('../../shared/app', clientNestedView, options)).not.toThrow()
        expect(() => assertClientBoundary('../User/loaders/userInfo', clientNestedView, options)).not.toThrow()
    })

    it('пропускает bare-импорты: их резолвит tsconfig стороны', () => {
        expect(() => assertClientBoundary('shared/app', clientView, options)).not.toThrow()
        expect(() => assertClientBoundary('users/s', clientView, options)).not.toThrow()
        expect(() => assertClientBoundary('react', clientView, options)).not.toThrow()
    })

    it('не проверяет импорты из серверной стороны', () => {
        expect(() => assertClientBoundary('../client/x', serverFile, options)).not.toThrow()
        expect(() => assertClientBoundary('../../server/db', serverFile, options)).not.toThrow()
    })

    it('пропускает виртуальные модули и i18n', () => {
        expect(() => assertClientBoundary('../../server/db', '\0virtual:tusten/routes', options)).not.toThrow()
        expect(() => assertClientBoundary('../../server/db', 'virtual:tusten/client-entry', options)).not.toThrow()
        expect(() => assertClientBoundary('../../server/db', undefined, options)).not.toThrow()
        expect(() => assertClientBoundary('i18n!HomePage', clientView, options)).not.toThrow()
    })

    it('проверяет путь без query/hash', () => {
        expect(() => assertClientBoundary('../../server/x?raw', clientNestedView, options)).toThrow(TustenError)
        expect(() => assertClientBoundary('../../server/x#frag', clientNestedView, options)).toThrow(TustenError)
    })

    it('сообщение содержит пути клиентского и серверного модулей', () => {
        const error = (() => {
            try {
                assertClientBoundary('../../server/db', clientNestedView, options)
            } catch (err) {
                return err as TustenError
            }
            return null
        })()

        expect(error).toBeInstanceOf(TustenError)
        expect(error?.message).toContain('client/HomePage/View.tsx')
        expect(error?.message).toContain('server/db')
        expect(error?.message).toContain('Service.call')
    })
})

describe('tustenPlugin: подключение гарда', () => {
    // Минимальный конфиг: для `resolveId` достаточно пустого дерева и путей.
    const routeTree = {
        byId: new Map(),
        paths: new Map(),
        layoutChains: new Map(),
        compiled: [],
    } as unknown as RouteTree
    const config = {
        client: {
            clientDir: 'client',
            css: [],
            globalLoaders: 'auto',
            components: { error: null, loading: null, notFound: null },
            root: { component: null, container: null },
            spaShell: { component: null },
            images: null,
        },
        server: { serverDir: 'server' },
        middleware: [],
        i18n: null,
        vite: {},
    } as unknown as ResolvedTustenConfig

    const resolveId = tustenPlugin({
        projectDir,
        clientDir: options.clientDir,
        config,
        routeTree,
    }).resolveId as (id: string, importer?: string) => unknown

    it('бросает TustenError на относительный импорт server/ из клиента', () => {
        expect(() => resolveId('../../server/db', clientNestedView)).toThrow(TustenError)
    })

    it('не трогает virtual-модули и bare-импорты', () => {
        expect(resolveId('virtual:tusten/routes')).toBe('\0virtual:tusten/routes')
        expect(resolveId('shared/app', clientView)).toBeNull()
    })
})
