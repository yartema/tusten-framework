import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../../../packages/tusten/src/core/config'
import { TustenError } from '../../../packages/tusten/src/core/errors'
import { defineConfig } from '../../../packages/tusten/src/core/define-config'

/** Временный корень. */
let tmpRoot: string

beforeAll(async () => {
    tmpRoot = await mkdtemp(join(tmpdir(), 'tusten-config-'))
})

afterAll(async () => {
    await rm(tmpRoot, { recursive: true, force: true })
})

/**
 * Создаёт пустой подкаталог для теста.
 *
 * @param name имя.
 * @returns абсолютный путь.
 */
async function makeProjectDir(name: string): Promise<string> {
    const dir = join(tmpRoot, name)
    await mkdir(dir, { recursive: true })
    return dir
}

describe('defineConfig', () => {
    it('возвращает тот же объект', () => {
        const cfg = { ssr: true, client: { clientDir: 'app' } }
        expect(defineConfig(cfg)).toBe(cfg)
    })

    it('пустой объект — валиден', () => {
        expect(defineConfig({})).toEqual({})
    })
})

describe('loadConfig', () => {
    it('нет конфига — TustenError', async () => {
        const dir = await makeProjectDir('empty-proj')
        await expect(loadConfig(dir)).rejects.toThrow(TustenError)
        await expect(loadConfig(dir)).rejects.toThrow(/Config not found/)
    })

    it('пустой конфиг — все дефолты', async () => {
        const dir = await makeProjectDir('defaults')
        await writeFile(join(dir, 'tusten.config.ts'), `export default {}\n`)
        const cfg = await loadConfig(dir)
        expect(cfg.ssr).toBe(true)
        expect(cfg.client.clientDir).toBe('client')
        expect(cfg.client.globalLoaders).toBe('auto')
        expect(cfg.server.serverDir).toBe('server')
        expect(cfg.server.port).toBe(3000)
        expect(cfg.server.host).toBe('localhost')
        expect(cfg.server.routes).toBeNull()
        expect(cfg.server.plugins).toBeNull()
        expect(cfg.fastify).toEqual({})
        expect(cfg.server.rpc.enabled).toBe(true)
        expect(cfg.server.rpc.url).toBe('/service')
        expect(cfg.client.css).toEqual([])
        expect(cfg.client.root).toEqual({
            component: null,
            container: { tag: 'div', id: 'root', attributes: {} },
        })
        expect(cfg.client.document).toEqual({ html: {}, body: {} })
        expect(cfg.client.head).toBeUndefined()
        expect(cfg.client.spaShell).toEqual({ mode: 'skeleton', component: null })
        expect(cfg.build.outDir).toBe('dist')
        expect(cfg.middleware).toEqual([])
        expect(cfg.client.components).toEqual({
            error: null,
            loading: null,
            notFound: null,
        })
    })

    it('пользовательские значения сохраняются', async () => {
        const dir = await makeProjectDir('custom')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default {
        ssr: false,
        client: {
          clientDir: 'app',
          css: ['styles/custom.css'],
          head: { favicon: '/favicon.svg', links: [{ rel: 'manifest', href: '/manifest.json' }] },
          root: {
            component: './App:Root',
            container: {
              tag: 'main',
              id: 'app',
              attributes: { class: 'shell', 'data-x': 1, hidden: true, skip: false },
            },
          },
        },
        server: { serverDir: 'srv', port: 4000, host: '127.0.0.1', rpc: false },
        build: { outDir: 'build' },
      }\n`,
        )
        const cfg = await loadConfig(dir)
        expect(cfg.ssr).toBe(false)
        expect(cfg.client.clientDir).toBe('app')
        expect(cfg.server.serverDir).toBe('srv')
        expect(cfg.server.port).toBe(4000)
        expect(cfg.server.host).toBe('127.0.0.1')
        expect(cfg.server.rpc.enabled).toBe(false)
        expect(cfg.client.css).toEqual(['styles/custom.css'])
        expect(cfg.client.head).toEqual({
            favicon: '/favicon.svg',
            links: [{ rel: 'manifest', href: '/manifest.json' }],
        })
        expect(cfg.client.root).toEqual({
            component: 'App:Root',
            container: {
                tag: 'main',
                id: 'app',
                attributes: { class: 'shell', 'data-x': 1, hidden: true },
            },
        })
        expect(cfg.build.outDir).toBe('build')
    })

    it('rpc: false — enabled: false', async () => {
        const dir = await makeProjectDir('rpc-off')
        await writeFile(join(dir, 'tusten.config.ts'), `export default { server: { rpc: false } }\n`)
        const cfg = await loadConfig(dir)
        expect(cfg.server.rpc.enabled).toBe(false)
    })

    it('rpc: {} — enabled по умолчанию true', async () => {
        const dir = await makeProjectDir('rpc-empty')
        await writeFile(join(dir, 'tusten.config.ts'), `export default { server: { rpc: {} } }\n`)
        const cfg = await loadConfig(dir)
        expect(cfg.server.rpc.enabled).toBe(true)
        expect(cfg.server.rpc.url).toBe('/service')
    })

    it('rpc.extendContext сохраняется', async () => {
        const dir = await makeProjectDir('rpc-ext')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default {
        server: {
          rpc: {
            extendContext: async (req) => ({ headers: req.headers }),
          },
        },
      }\n`,
        )
        const cfg = await loadConfig(dir)
        expect(typeof cfg.server.rpc.extendContext).toBe('function')
    })

    it('tusten.config.js — тоже работает', async () => {
        const dir = await makeProjectDir('js-config')
        await writeFile(join(dir, 'tusten.config.js'), `export default { ssr: false }\n`)
        const cfg = await loadConfig(dir)
        expect(cfg.ssr).toBe(false)
    })

    it('default — не объект → TustenError', async () => {
        const dir = await makeProjectDir('bad-config')
        await writeFile(join(dir, 'tusten.config.ts'), `export default null\n`)
        await expect(loadConfig(dir)).rejects.toThrow(/must export a default object/)
    })

    it('нет export default → TustenError (а не молчаливый дефолт)', async () => {
        const dir = await makeProjectDir('no-default-config')
        // Вызов без экспорта: модуль исполняется без ошибок, но namespace пустой.
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `const config = { client: { css: ['Theme/base.css'] } }\nvoid config\n`,
        )
        await expect(loadConfig(dir)).rejects.toThrow(/must export a default object/)
    })

    it('компоненты error/loading/notFound', async () => {
        const dir = await makeProjectDir('components')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default {
        client: {
          components: {
            error: 'shared/Error:Err',
            loading: 'shared/Loading:Load',
            notFound: 'shared/NotFound:NF',
          },
        },
      }\n`,
        )
        const cfg = await loadConfig(dir)
        expect(cfg.client.components.error).toBe('shared/Error:Err')
        expect(cfg.client.components.loading).toBe('shared/Loading:Load')
        expect(cfg.client.components.notFound).toBe('shared/NotFound:NF')
    })

    it('client.spaShell — режимы и компонент', async () => {
        const empty = await makeProjectDir('spa-shell-empty')
        await writeFile(join(empty, 'tusten.config.ts'), `export default { client: { spaShell: 'empty' } }\n`)
        expect((await loadConfig(empty)).client.spaShell).toEqual({ mode: 'empty', component: null })

        const custom = await makeProjectDir('spa-shell-custom')
        await writeFile(
            join(custom, 'tusten.config.ts'),
            `export default { client: { spaShell: { component: ' shared/Skeleton:Shell ', mode: 'empty' } } }\n`,
        )
        expect((await loadConfig(custom)).client.spaShell).toEqual({
            mode: 'empty',
            component: 'shared/Skeleton:Shell',
        })

        const fallback = await makeProjectDir('spa-shell-fallback')
        await writeFile(
            join(fallback, 'tusten.config.ts'),
            `export default { client: { spaShell: { component: 'shared/Skeleton' } } }\n`,
        )
        expect((await loadConfig(fallback)).client.spaShell).toEqual({
            mode: 'skeleton',
            component: 'shared/Skeleton',
        })

        const short = await makeProjectDir('spa-shell-short')
        await writeFile(
            join(short, 'tusten.config.ts'),
            `export default { client: { spaShell: ' shared/Skeleton:Shell ' } }\n`,
        )
        expect((await loadConfig(short)).client.spaShell).toEqual({
            mode: 'skeleton',
            component: 'shared/Skeleton:Shell',
        })
    })

    it.each([
        [`''`, /non-empty string/],
        ['{ mode: "unknown" }', /spaShell.mode must be/],
        ["{ component: '' }", /spaShell.component must be a non-empty/],
        ['{ component: 42 }', /spaShell.component must be a non-empty/],
        ['[]', /client.spaShell must be/],
        ['42', /client.spaShell must be/],
    ])('client.spaShell: %s → TustenError', async (value, message) => {
        const dir = await makeProjectDir(`spa-shell-bad-${value.replace(/[^a-z0-9]+/gi, '-')}`)
        await writeFile(join(dir, 'tusten.config.ts'), `export default { client: { spaShell: ${value} } }\n`)
        await expect(loadConfig(dir)).rejects.toThrow(message)
    })

    it('client.root — короткая строка задаёт только component', async () => {
        const dir = await makeProjectDir('root-short')
        await writeFile(join(dir, 'tusten.config.ts'), `export default { client: { root: 'Page/Controller:Root' } }\n`)
        expect((await loadConfig(dir)).client.root).toEqual({
            component: 'Page/Controller:Root',
            container: { tag: 'div', id: 'root', attributes: {} },
        })
    })

    it('client.root.container — нормализуется и сортирует атрибуты', async () => {
        const dir = await makeProjectDir('root-element')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default {
        client: {
          root: {
            component: 'Page/Controller:Root',
            container: {
              tag: 'Main',
              id: 'app',
              attributes: { 'data-b': 'x', class: 'shell', hidden: true, skip: false },
            },
          },
        },
      }\n`,
        )
        expect((await loadConfig(dir)).client.root).toEqual({
            component: 'Page/Controller:Root',
            container: {
                tag: 'main',
                id: 'app',
                attributes: { class: 'shell', 'data-b': 'x', hidden: true },
            },
        })
    })

    it('client.root.container — id: false убирает id', async () => {
        const dir = await makeProjectDir('root-element-no-id')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { client: { root: { container: { id: false } } } }\n`,
        )
        expect((await loadConfig(dir)).client.root.container).toEqual({
            tag: 'div',
            id: null,
            attributes: {},
        })
    })

    it('client.root.container — запрещённый тег и атрибуты', async () => {
        const badTag = await makeProjectDir('root-element-bad-tag')
        await writeFile(
            join(badTag, 'tusten.config.ts'),
            `export default { client: { root: { container: { tag: 'body' } } } }\n`,
        )
        await expect(loadConfig(badTag)).rejects.toThrow(/root\.container\.tag/)

        const badAttr = await makeProjectDir('root-element-bad-attr')
        await writeFile(
            join(badAttr, 'tusten.config.ts'),
            `export default { client: { root: { container: { attributes: { onclick: 'x()' } } } } }\n`,
        )
        await expect(loadConfig(badAttr)).rejects.toThrow(/event handler "onclick" is not allowed/)
    })

    it('client.document — атрибуты html/body нормализуются и сортируются', async () => {
        const dir = await makeProjectDir('document-attrs')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default {
        client: {
          document: {
            html: { 'data-b': 'x', class: 'dark', hidden: true, skip: false },
            body: { class: 'antialiased', 'data-x': 1 },
          },
        },
      }\n`,
        )
        expect((await loadConfig(dir)).client.document).toEqual({
            html: { class: 'dark', 'data-b': 'x', hidden: true },
            body: { class: 'antialiased', 'data-x': 1 },
        })
    })

    it('client.document — on* и невалидные атрибуты запрещены', async () => {
        const badEvent = await makeProjectDir('document-bad-event')
        await writeFile(
            join(badEvent, 'tusten.config.ts'),
            `export default { client: { document: { body: { onload: 'x()' } } } }\n`,
        )
        await expect(loadConfig(badEvent)).rejects.toThrow(
            /client\.document\.body: event handler "onload" is not allowed/,
        )

        const badName = await makeProjectDir('document-bad-name')
        await writeFile(
            join(badName, 'tusten.config.ts'),
            `export default { client: { document: { html: { '1bad': 'x' } } } }\n`,
        )
        await expect(loadConfig(badName)).rejects.toThrow(/client\.document\.html: invalid attribute name "1bad"/)

        const badShape = await makeProjectDir('document-bad-shape')
        await writeFile(join(badShape, 'tusten.config.ts'), `export default { client: { document: [] } }\n`)
        await expect(loadConfig(badShape)).rejects.toThrow(/client\.document must be an object/)
    })

    it('client.globalLoaders — явный список спек нормализуется (без ./, Windows-разделители, дубликаты)', async () => {
        const dir = await makeProjectDir('global-loaders-list')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default {
        client: {
          globalLoaders: ['./Page/Page', 'User\\\\User.loader', 'Page/Page'],
        },
      }\n`,
        )
        const cfg = await loadConfig(dir)
        expect(cfg.client.globalLoaders).toEqual(['Page/Page', 'User/User.loader'])
    })

    it('client.globalLoaders — невалидные значения → TustenError', async () => {
        const notAuto = await makeProjectDir('global-loaders-not-auto')
        await writeFile(join(notAuto, 'tusten.config.ts'), `export default { client: { globalLoaders: 'all' } }\n`)
        await expect(loadConfig(notAuto)).rejects.toThrow(/must be "auto" or an array/)

        const withExport = await makeProjectDir('global-loaders-export')
        await writeFile(
            join(withExport, 'tusten.config.ts'),
            `export default { client: { globalLoaders: ['Page/Page:loader'] } }\n`,
        )
        await expect(loadConfig(withExport)).rejects.toThrow(/must be a module path without ":export"/)

        const escape = await makeProjectDir('global-loaders-escape')
        await writeFile(
            join(escape, 'tusten.config.ts'),
            `export default { client: { globalLoaders: ['../secret.loader.ts'] } }\n`,
        )
        await expect(loadConfig(escape)).rejects.toThrow(/must be relative to clientDir/)

        const empty = await makeProjectDir('global-loaders-empty')
        await writeFile(join(empty, 'tusten.config.ts'), `export default { client: { globalLoaders: [] } }\n`)
        await expect(loadConfig(empty)).rejects.toThrow(/must not be an empty array/)
    })

    it('удалённые client.layouts и client.rootElement — warn и игнорируются', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const dir = await makeProjectDir('legacy-root-config')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default {
        client: {
          layouts: { main: 'layouts/Main' },
          rootElement: { id: 'app' },
        },
      }\n`,
        )

        const cfg = await loadConfig(dir)
        expect(cfg.client.root.component).toBeNull()
        expect(cfg.client.root.container.id).toBe('root')
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('client.layouts is removed'))
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('client.rootElement is removed'))
        warn.mockRestore()
    })

    it('runtimeConfig.public', async () => {
        const dir = await makeProjectDir('runtime')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default {
        runtimeConfig: { public: { apiUrl: 'https://api.example.com' } },
      }\n`,
        )
        const cfg = await loadConfig(dir)
        expect(cfg.runtimeConfig.public).toEqual({
            apiUrl: 'https://api.example.com',
        })
    })

    it('без i18n — фича выключена (null)', async () => {
        const dir = await makeProjectDir('i18n-absent')
        await writeFile(join(dir, 'tusten.config.ts'), `export default {}\n`)
        expect((await loadConfig(dir)).i18n).toBeNull()
    })

    it('i18n — нормализуется, дубликаты locale убираются', async () => {
        const dir = await makeProjectDir('i18n-ok')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { i18n: { defaultLocale: 'ru', locales: ['ru', 'en', 'ru', 'pt-BR'] } }\n`,
        )
        expect((await loadConfig(dir)).i18n).toEqual({
            defaultLocale: 'ru',
            locales: ['ru', 'en', 'pt-BR'],
            key: 'lang',
        })
    })

    it('i18n.key — сохраняется в нормализованном конфиге', async () => {
        const dir = await makeProjectDir('i18n-key')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { i18n: { defaultLocale: 'ru', locales: ['ru'], key: 'my_locale' } }\n`,
        )
        expect((await loadConfig(dir)).i18n).toEqual({
            defaultLocale: 'ru',
            locales: ['ru'],
            key: 'my_locale',
        })
    })

    it('i18n.key — обрезается по краям', async () => {
        const dir = await makeProjectDir('i18n-key-trim')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { i18n: { defaultLocale: 'ru', locales: ['ru'], key: '  my_locale  ' } }\n`,
        )
        expect((await loadConfig(dir)).i18n?.key).toBe('my_locale')
    })

    it('пустой i18n.key — TustenError', async () => {
        const dir = await makeProjectDir('i18n-key-empty')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { i18n: { defaultLocale: 'ru', locales: ['ru'], key: '' } }\n`,
        )
        await expect(loadConfig(dir)).rejects.toThrow(/i18n\.key must be a valid cookie name/)
    })

    it('i18n.key с недопустимыми символами — TustenError', async () => {
        const dir = await makeProjectDir('i18n-key-invalid')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { i18n: { defaultLocale: 'ru', locales: ['ru'], key: 'my locale;path=/' } }\n`,
        )
        await expect(loadConfig(dir)).rejects.toThrow(/i18n\.key must be a valid cookie name/)
    })

    it('i18n.key не строка — TustenError', async () => {
        const dir = await makeProjectDir('i18n-key-type')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { i18n: { defaultLocale: 'ru', locales: ['ru'], key: 42 } }\n`,
        )
        await expect(loadConfig(dir)).rejects.toThrow(/i18n\.key must be a valid cookie name/)
    })

    it('defaultLocale вне locales — TustenError', async () => {
        const dir = await makeProjectDir('i18n-bad-default')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { i18n: { defaultLocale: 'de', locales: ['ru', 'en'] } }\n`,
        )
        await expect(loadConfig(dir)).rejects.toThrow(/defaultLocale "de" must be one of/)
    })

    it('пустой locales — TustenError', async () => {
        const dir = await makeProjectDir('i18n-empty')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { i18n: { defaultLocale: 'ru', locales: [] } }\n`,
        )
        await expect(loadConfig(dir)).rejects.toThrow(/non-empty array/)
    })

    it('locale с разделителями пути — TustenError (locale попадает в путь к файлу)', async () => {
        const dir = await makeProjectDir('i18n-traversal')
        await writeFile(
            join(dir, 'tusten.config.ts'),
            `export default { i18n: { defaultLocale: '../x', locales: ['../x'] } }\n`,
        )
        await expect(loadConfig(dir)).rejects.toThrow(/invalid locale "..\/x"/)
    })

    describe('client.images', () => {
        it('по умолчанию выключено', async () => {
            const dir = await makeProjectDir('images-off')
            await writeFile(join(dir, 'tusten.config.ts'), `export default {}\n`)
            expect((await loadConfig(dir)).client.images).toBeNull()
        })

        it('false выключает, пустой объект включает дефолты', async () => {
            const off = await makeProjectDir('images-false')
            await writeFile(join(off, 'tusten.config.ts'), `export default { client: { images: false } }\n`)
            expect((await loadConfig(off)).client.images).toBeNull()

            const on = await makeProjectDir('images-defaults')
            await writeFile(join(on, 'tusten.config.ts'), `export default { client: { images: {} } }\n`)
            expect((await loadConfig(on)).client.images).toEqual({
                widths: [320, 640, 960, 1280, 1920],
                formats: ['avif', 'webp'],
                quality: 75,
            })
        })

        it('ширины сортируются и дедуплицируются', async () => {
            const dir = await makeProjectDir('images-custom')
            await writeFile(
                join(dir, 'tusten.config.ts'),
                `export default { client: { images: { widths: [960, 320, 960], formats: ['webp', 'avif', 'webp'], quality: 60 } } }\n`,
            )
            expect((await loadConfig(dir)).client.images).toEqual({
                widths: [320, 960],
                formats: ['webp', 'avif'],
                quality: 60,
            })
        })

        it.each([
            ['widths: []', /widths must be a non-empty array/],
            ['widths: [0]', /invalid width/],
            ['widths: [1.5]', /invalid width/],
            ['widths: [20000]', /invalid width/],
            ['formats: []', /formats must be a non-empty array/],
            ["formats: ['gif']", /unsupported format/],
            ['quality: 0', /quality must be an integer/],
            ['quality: 101', /quality must be an integer/],
            ['quality: 75.5', /quality must be an integer/],
        ])('%s → TustenError', async (body, message) => {
            const dir = await makeProjectDir(`images-bad-${body.replace(/[^a-z0-9]+/gi, '-')}`)
            await writeFile(join(dir, 'tusten.config.ts'), `export default { client: { images: { ${body} } } }\n`)
            await expect(loadConfig(dir)).rejects.toThrow(message)
        })

        it('не объект → TustenError', async () => {
            const dir = await makeProjectDir('images-shape')
            await writeFile(join(dir, 'tusten.config.ts'), `export default { client: { images: [] } }\n`)
            await expect(loadConfig(dir)).rejects.toThrow(/client.images must be false or an object/)
        })
    })

    it('publicDir — по умолчанию public', async () => {
        const dir = await makeProjectDir('public-default')
        await writeFile(join(dir, 'tusten.config.ts'), `export default {}\n`)
        expect((await loadConfig(dir)).publicDir).toBe('public')
    })

    it('publicDir — false отключает каталог, строка нормализуется', async () => {
        const off = await makeProjectDir('public-off')
        await writeFile(join(off, 'tusten.config.ts'), `export default { publicDir: false }\n`)
        expect((await loadConfig(off)).publicDir).toBeNull()

        const custom = await makeProjectDir('public-custom')
        await writeFile(join(custom, 'tusten.config.ts'), `export default { publicDir: '  ./static  ' }\n`)
        expect((await loadConfig(custom)).publicDir).toBe('static')
    })

    it('publicDir — пустая строка и не строка → TustenError', async () => {
        const empty = await makeProjectDir('public-empty')
        await writeFile(join(empty, 'tusten.config.ts'), `export default { publicDir: '' }\n`)
        await expect(loadConfig(empty)).rejects.toThrow(/publicDir must be a non-empty path/)

        const badType = await makeProjectDir('public-bad-type')
        await writeFile(join(badType, 'tusten.config.ts'), `export default { publicDir: 42 }\n`)
        await expect(loadConfig(badType)).rejects.toThrow(/publicDir must be a string or false/)
    })

    it('server.compress — по умолчанию включён (br + gzip)', async () => {
        const dir = await makeProjectDir('compress-default')
        await writeFile(join(dir, 'tusten.config.ts'), `export default {}\n`)
        expect((await loadConfig(dir)).server.compress).toEqual({
            threshold: 1024,
            encodings: ['br', 'gzip'],
            ssr: true,
        })
    })

    it('server.compress — false выключает, объект нормализуется', async () => {
        const off = await makeProjectDir('compress-off')
        await writeFile(join(off, 'tusten.config.ts'), `export default { server: { compress: false } }\n`)
        expect((await loadConfig(off)).server.compress).toBeNull()

        const custom = await makeProjectDir('compress-custom')
        await writeFile(
            join(custom, 'tusten.config.ts'),
            `export default { server: { compress: { threshold: 0, encodings: ['gzip', 'gzip'], ssr: false } } }\n`,
        )
        expect((await loadConfig(custom)).server.compress).toEqual({
            threshold: 0,
            encodings: ['gzip'],
            ssr: false,
        })
    })

    it('server.compress — некорректные значения → TustenError', async () => {
        const badThreshold = await makeProjectDir('compress-bad-threshold')
        await writeFile(
            join(badThreshold, 'tusten.config.ts'),
            `export default { server: { compress: { threshold: -1 } } }\n`,
        )
        await expect(loadConfig(badThreshold)).rejects.toThrow(/threshold must be a non-negative number/)

        const badEncoding = await makeProjectDir('compress-bad-encoding')
        await writeFile(
            join(badEncoding, 'tusten.config.ts'),
            `export default { server: { compress: { encodings: ['zstd'] } } }\n`,
        )
        await expect(loadConfig(badEncoding)).rejects.toThrow(/unsupported encoding "zstd"/)

        const emptyEncodings = await makeProjectDir('compress-empty-encodings')
        await writeFile(
            join(emptyEncodings, 'tusten.config.ts'),
            `export default { server: { compress: { encodings: [] } } }\n`,
        )
        await expect(loadConfig(emptyEncodings)).rejects.toThrow(/encodings must be a non-empty array/)
    })
})
