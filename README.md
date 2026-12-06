# Tusten Framework

> **Fullstack React framework** on **React 19** + **Fastify 5** + **Vite**.

[![npm beta](https://img.shields.io/npm/v/@tusten/core/beta.svg?label=npm%20beta&color=blue)](https://www.npmjs.com/package/@tusten/core)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node](https://img.shields.io/badge/Node-%3E%3D20-339933.svg)](https://nodejs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB.svg)](https://react.dev)
[![Fastify](https://img.shields.io/badge/Fastify-5-000000.svg)](https://fastify.dev)
[![Vite](https://img.shields.io/badge/Vite-6%20%7C%208-646CFF.svg)](https://vitejs.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6.svg)](https://www.typescriptlang.org)

**tusten** — мета-фреймворк уровня Nuxt/Next, который собирается из трёх проверенных инструментов: React, Fastify, Vite. Устанавливается как зависимость, сканирует `client/`, строит карту маршрутов, поднимает сервер с SSR/SPA и JSON-RPC 2.0 — без магии, без RSC, без Server Actions.

> ⚠️ **Beta (`@tusten/core@0.2.0-beta.8`).**
>
> - Новый проект: `npm create tusten-app@latest my-app` (или `pnpm create tusten-app my-app`)
> - Установка в существующий проект: `pnpm add @tusten/core@beta`
> - Импорт: `import { defineConfig } from '@tusten/core'`
> - Bin: `tusten dev`, `tusten build`, `tusten start`, `tusten inspect`
> - **API стабилизируется**, breaking changes — только в минорных версиях.
> - **Не для production** без тестов и ревью.
> - Что нового в beta.8 — Data-слой (`Record` / `RecordSet` / `DataSet` / `Query` / `Memory` / `Service`, `ListSlice` / `ItemSlice`, `useRecord` / `useRecordSet`), новый формат RPC-объектов и структурная валидация (`defineObject`, хуки `before` / `after`, `registerRpcType`), per-page `<head>` и атрибуты `<html>/<body>`, `<Image>` с avif/webp, импорты без префиксов (`client/tsconfig.json` / `server/tsconfig.json` + гард границ), `setQuery` / `useQueryState`, `useHistoryState`, `useActiveLink`, `href()`, алиасы маршрутов и заглушка SPA-шела: [`packages/tusten/CHANGELOG.md`](https://github.com/yartema/tusten-framework/blob/main/packages/tusten/CHANGELOG.md).
> - Следите за [Releases](https://github.com/yartema/tusten-framework/releases).

---

## ✨ Что внутри

- **SSR из коробки** — `renderToPipeableStream` + `hydrateRoot`, стриминг, единый React Context между сервером и клиентом.
- **SPA по требованию** — глобально (`ssr: false`), per-route (`route.ssr: false`) или через `?noSSR=true` для отладки. До выполнения `client.js` сервер отдаёт заглушку из `client.spaShell` (по умолчанию спиннер с инлайн-CSS), поэтому белого экрана на медленной сети нет.
- **Файловый роутинг** — `client/*/router.ts` → `defineRoute([...])`. Динамические сегменты через `slug: ['/regex:[a-z0-9-]+']` или `path: '/blog/:slug'`.
- **Вложенные layouts** — `route.layout` (строка/массив), наследование по `parentId`, замена/сброс цепочки; layout всегда опционален. `<Outlet/>` или `props.children` на выбор.
- **Root controller** — `client.root`: одна оболочка приложения на все страницы и состояния (SSR, loading, error, 404) с route/router/status и своим React-контекстом.
- **SEO / meta** — `metaConfig` на маршруте: статика (`title`, `meta[]`, `microdata`) + динамика через `readMethod` (JSON-RPC) или `getMetaCallback`. Плюс глобальный `client.head` (favicon/links/fonts/noscript) и per-page `<head>` (`favicon`, canonical/links, preload шрифтов, `noscript`), которые переопределяют дефолт, и атрибуты `<html>/<body>` (тема, `dir`). На SPA-переходах `<head>` синхронизируется. `usePageMeta` — для компонента. JSON-LD из коробки.
- **i18n клиентских модулей** — `import rk from 'i18n!HomePage'`, словари `client/<Module>/lang/<locale>/<locale>.json`, `template()` с ICU-plural, `setLocale()` через cookie. SSR встраивает переводы в HTML — гидрация без mismatch.
- **JSON-RPC 2.0 из коробки** — `defineObject` в `server/**/*.meta.ts`, endpoint `/service`, batch, docs-описание `params`/`result`, alias'ы, `isService`, хуки `before`/`after`, `registerRpcType` для прикладных типов, auth, `ctx.call`, `ctx.describe()`. Standard Schema (valibot / zod / arktype) по-прежнему поддерживается. Служебные методы вроде `System.Describe` объявляет само приложение.
- **Три реестра middleware** — client-page, server-page, server-api. Не смешиваются, наследуются по `parentId`.
- **Слайсы** — собственный реактивный store (`Slice` / `AbstractSlice` / `SliceRegistry`). Page-scoped и global, `destroy()` / `isDestroyed()` при навигации, `_initState(result, config)` с сериализацией `config` в SSR-state, мерж `setState` для plain-объектов, атомарная подмена страницы через `adoptPage()`, `useSlice` / `useStrictSlice` / `useSliceRef`.
- **Навигация** — единый хук `useNavigation()` (`pathname` / `params` / `query` / `route` + `push` / `replace` / `back` / `prefetch` / `setQuery` / `reload`), `href(id, params)` для сборки URL по маршруту, `useQueryState()` для UI-состояния в query, `useHistoryState()` и `useActiveLink()`; `getRouter()` доступен обработчикам, сервисам и таймерам вне React.
- **Изображения** — `<Image>` с обязательными `width`/`height`, lazy по умолчанию, `priority` для LCP и responsive `srcset` (avif/webp) через опциональный `sharp`.
- **Cross-page кэш в `Service`** — TTL, `invalidate()`, LRU-эвикция (`cacheMaxEntries`, default 500), `<Link prefetch>` заполняет кэш по hover, touch и focus. Не на уровне страниц — на уровне вызовов.
- **`devalue` для сериализации** — `Map`, `Set`, `Date`, `BigInt`, `undefined`, `NaN`, циклы переживают SSR и восстанавливаются на клиенте.
- **Client-safe разделение** — три runtime-точки входа: `@tusten/core` (pure TS), `@tusten/core/server` (Node-only), `@tusten/core/client` (React), плюс types-only `@tusten/core/i18n` для `i18n!*`. `@tusten/core` не тянет jiti/fastify/vite.
- **Error boundaries / Loading / Not Found** — через `client.components`, с дефолтами `RootErrorBoundary` / `RootLoading` / `RootNotFound`.
- **Prod build** — `tusten build` → `dist/client` + `dist/server`. `tusten start` — Fastify + статика.
- **1147 unit-тестов** (Vitest, 78 файлов, `tests/tusten`) — ядро покрыто на 90%+, CI на GitHub Actions.

---

## 🚀 Быстрый старт

### Из шаблона

```bash
pnpm create tusten-app my-app
cd my-app
pnpm dev
```

Шаблон уже включает SSR, **включённый JSON-RPC** (`server/app/App.meta.ts` + вызов через `Service` в `client/Page/Factories/appInfo.ts`), статику `public/`, сжатие ответов и **`AGENTS.md`** — инструкции для ИИ-агентов по API, соглашениям и рабочим процессам фреймворка (`CLAUDE.md` ссылается на него).

### Из npm

```bash
mkdir my-app && cd my-app
pnpm init -y
pnpm add @tusten/core@beta react react-dom fastify vite @vitejs/plugin-react
pnpm add -D typescript @types/react @types/react-dom
```

Создайте `tusten.config.ts`:

```ts
import { defineConfig } from '@tusten/core'

export default defineConfig({
    ssr: true,
    client: {
        css: ['styles/main.css'],
    },
})
```

Создайте `client/HomePage/router.ts`, `client/HomePage/view.tsx`, `client/layouts/Main.tsx` (примеры ниже) и запустите:

```bash
pnpm exec tusten dev
# → http://127.0.0.1:3000
```

### Из монорепо (для разработки)

```bash
git clone https://github.com/yartema/tusten-framework.git
cd tusten-framework
pnpm install
pnpm dev:basic
```

Откройте **http://127.0.0.1:3000** — демо на Tailwind v4 с 4 страницами (Home / About / Blog / Admin), API, JSON-RPC, meta, i18n (ru/en) и вложенными layouts. На Windows используйте `127.0.0.1`, а не `localhost` (последний может резолвиться в `::1`).

**Другие команды:**

```bash
pnpm lint                                        # ESLint
pnpm typecheck                                   # tsc --noEmit
pnpm test                                        # Vitest (1147 тестов, 78 файлов)
pnpm inspect:basic                               # dump маршрутов, RPC-методов и i18n-словарей
pnpm build:basic                                 # prod-сборка
pnpm start:basic                                 # prod-сервер
```

---

## 🧑‍💻 Как это выглядит

### Маршрут

```ts
// client/HomePage/router.ts
import { defineRoute } from '@tusten/core'

export default defineRoute([
    {
        id: 'home',
        index: true, // URL: /
        layout: 'layouts/Main', // путь до layout'а; можно не задавать
        middleware: [{ id: 'auth', handler: 'client/middleware/auth' }],
        metaConfig: {
            title: 'Главная',
            meta: [{ name: 'description', content: 'Home page' }],
        },
        contentConfig: {
            // обязателен только template
            workspaceConfig: { template: 'HomePage/view:View' },
            // необязательно: без prefetchConfig у страницы нет page-слайсов
            prefetchConfig: {
                configLoader: 'HomePage/Factories/Root',
                dependencies: ['userInfo'], // глобальный loader
            },
        },
    },
])
```

Обязательные поля маршрута — только `id` и `contentConfig.workspaceConfig.template`.
`layout`, `index`, `metaConfig`, `middleware`, `path` / `slug`, `ssr`, `meta` и
`contentConfig.prefetchConfig` можно не задавать. Глобальные слайсы
(`*.loader.ts`) тоже опциональны: страница без загрузчиков собирается и
рендерится, `globalRegistry` при этом пустой.

**Динамический маршрут с meta из RPC:**

```ts
// client/BlogPage/router.ts
export default defineRoute([
    {
        id: 'blog',
        slug: ['/regex:[a-z0-9-]+'],
        layout: 'layouts/Main',
        metaConfig: {
            readMethod: 'Blogs.ReadMetaInfo', // вернёт { title, meta[], microdata }
            cache: 60_000,
            meta: [
                // статика мержится: [...static, ...fromMethod]
                { name: 'og:type', content: 'article', attribute: 'property' },
            ],
        },
        contentConfig: {/* ... */},
    },
])
```

### SEO / meta

Три уровня (по убыванию приоритета):

1. **`readMethod`** — путь до JSON-RPC метода (`'Blogs.ReadMetaInfo'`). Вызывается с полным URL. Возвращает `{ title?, meta?: MetaTag[], microdata?: object }`.
2. **`getMetaCallback`** — путь до функции `(metaConfig) => Promise<MetaResult>`. Вызывается, если `readMethod` не задан.
3. **Статика** в `metaConfig`: `title`, `meta: MetaTag[]`, `microdata`.

**Мерж статики и метода:**

- `meta` — конкатенация: `[...static, ...fromMethod]` (статика первая).
- `microdata` — shallow merge: `{ ...static, ...fromMethod }`.
- `title` — приоритет: `fromMethod.title` > `metaConfig.title` > `'Страница'`.
- `head` — приоритет: `client.head` (дефолт приложения) → `metaConfig.head` → результат метода. `links`/`fonts` конкатенируются, `favicon`/`noscript` переопределяются.
- `document` — атрибуты страницы ложатся поверх `client.document`, `class` склеивается (базовый + страницы).

`MetaTag = { name: string; content: string; attribute?: 'name' | 'property' }` — для OG/Twitter указывайте `attribute: 'property'`.

**Глобальный `<head>` приложения** — дефолт для всех страниц. Страница переопределяет `favicon`/`noscript` и дописывает свои `links`/`fonts`:

```ts
// tusten.config.ts
export default defineConfig({
    client: {
        head: {
            favicon: '/favicon.svg',
            links: [{ rel: 'manifest', href: '/manifest.json' }],
        },
    },
})
```

**Per-page `<head>` и атрибуты документа** — то, что раньше приходилось делать руками в root controller:

```ts
// client/BlogPage/router.ts
export default defineRoute([
    {
        id: 'blog',
        slug: [':slug'],
        metaConfig: {
            document: { html: { class: 'theme-dark' }, body: { class: 'article' } },
            head: {
                favicon: '/favicon.ico',
                links: [
                    { rel: 'canonical', href: '/blog' },
                    { rel: 'alternate', href: '/en/blog', attributes: { hreflang: 'en' } },
                ],
                fonts: [{ href: '/fonts/inter.woff2', type: 'font/woff2' }],
                // сырой HTML внутри <noscript> в <head>
                noscript: '<meta http-equiv="refresh" content="0;url=/no-js">',
            },
        },
        contentConfig: {/* ... */},
    },
])
```

`MetaResult` из `readMethod`/`getMetaCallback` принимает те же `document`/`head` — их можно вычислять на сервере по URL:

```ts
return {
    title: post.title,
    document: { html: { 'data-theme': post.theme } },
    head: { favicon: post.favicon, links: [{ rel: 'canonical', href: post.url }] },
}
```

На SPA-переходах `applyPageMeta` синхронизирует `<title>`, `meta`, JSON-LD, ссылки и атрибуты документа; `lang` не трогает — им владеет i18n.

**Серверный handler `readMethod`:**

```ts
// server/blogs/Blogs.meta.ts
import { defineObject } from '@tusten/core/server'

export default defineObject({
    name: 'Blogs',
    comment: 'Блог',
    methods: [
        {
            name: 'Blogs.ReadMetaInfo',
            comment: 'Возвращает meta для поста',
            params: [{ name: 'url', type: { kind: 'string' } }],
            handler: async ({ url }) => {
                const slug = new URL(url, 'https://x').pathname.split('/').pop() ?? 'unknown'
                return {
                    title: `Post ${slug} — Blog`,
                    meta: [
                        { name: 'description', content: `Post ${slug}` },
                        { name: 'og:title', content: `Post ${slug}`, attribute: 'property' as const },
                    ],
                    microdata: {
                        '@context': 'https://schema.org',
                        '@type': 'BlogPosting',
                        headline: `Post ${slug}`,
                    },
                }
            },
        },
    ],
})
```

**Клиентский `usePageMeta` (client-only, для динамики внутри компонента):**

```tsx
import { usePageMeta } from '@tusten/core/client'

export function View() {
    usePageMeta({
        title: 'Custom title',
        meta: [{ name: 'description', content: '...' }],
        microdata: { '@type': 'Article' },
    })
    return <div>...</div>
}
```

SSR — no-op (meta из `metaConfig` уже в `<head>`).

### Prefetch фабрик

```ts
// client/HomePage/Factories/Root.ts
import type { FactoryMap, TustenRouter } from '@tusten/core'

export default function getConfig(configParams: Record<string, unknown>, router: TustenRouter): FactoryMap {
    return {
        UserList: {
            dataFactoryName: 'HomePage/Factories/usersList:UserListLoader',
            dataFactoryArguments: { limit: 10 },
            dependencies: [],
        },
    }
}
```

### Слайс + изоморфный `loadData`

```ts
// client/User/Record/User.ts
import { Record as EntityRecord, defineRecord } from '@tusten/core'

export interface UserData {
    id: number
    name: string
}

export class User extends EntityRecord<UserData> {
    static readonly entityName = 'User'

    protected readonly _keyProperty = 'id'
}

defineRecord(User)
```

```ts
// client/HomePage/Factories/usersList.ts
import { ListSlice, Query, Service, type FactoryImplementation, type RecordSet } from '@tusten/core'
import { User, type UserData } from 'User/Record/User'

export const usersService = new Service<UserData>({
    endpoint: 'Users',
    binding: { query: 'List' },
    record: User,
    keyProperty: 'id',
    cache: 30_000, // TTL
    cacheMaxEntries: 500, // LRU limit (default 500)
})

export class UserListSlice extends ListSlice<UserData> {}

export const UserListLoader: FactoryImplementation<RecordSet<UserData>> = {
    async loadData(args) {
        const limit = (args.limit as number) ?? 10
        return usersService.query(new Query().limit(limit))
    },
    slice: UserListSlice,
    // Необязательно: динамические args поверх `dataFactoryArguments`, изоморфно.
    // getDataFactoryArguments: async () => ({ limit: 20 }),
}
```

`Service` и `Memory` возвращают `DataSet`, `ListSlice` кладёт в state live
`RecordSet`, а `useRecordSet` ререндерит на мутации записей. Функции в state
переживают SSR только через `defineFunction`. Подробно —
[`docs/Data.md`](https://github.com/yartema/tusten-framework/blob/main/docs/Data.md).

Подробные руководства: [`docs/Factories.md`](https://github.com/yartema/tusten-framework/blob/main/docs/Factories.md) — фабрики,
аргументы, зависимости и ошибки; [`docs/Slices.md`](https://github.com/yartema/tusten-framework/blob/main/docs/Slices.md) — слайсы,
`setState`, хуки, жизненный цикл и сериализация; [`docs/Data.md`](https://github.com/yartema/tusten-framework/blob/main/docs/Data.md) —
`Record`/`RecordSet`/`DataSet`/`Query`/`Memory`/`Service`; [`docs/RPC.md`](https://github.com/yartema/tusten-framework/blob/main/docs/RPC.md) —
формат `defineObject`, типы, хуки, валидация и `/rpc`. Полный справочник
клиентского API (`@tusten/core/client` и client-safe `@tusten/core`) —
[`docs/ClientAPI.md`](https://github.com/yartema/tusten-framework/blob/main/docs/ClientAPI.md).

### Компонент

```tsx
// client/HomePage/view.tsx
import { useRecordSet, useNavigation, Link } from '@tusten/core/client'
import type { UserData } from 'User/Record/User'

export function View() {
    const users = useRecordSet<UserData>('UserList')
    const nav = useNavigation()

    if (!users) return <div>Loading…</div>

    return (
        <div>
            <h1>HomePage ({nav.pathname})</h1>
            <p>Users: {users.getCount()}</p>
            <ul>
                {users.getItems().map((user) => (
                    <li key={user.id}>{user.name}</li>
                ))}
            </ul>
            <Link href="/about" prefetch>
                → About (SPA, prefetch on hover/touch/focus)
            </Link>
        </div>
    )
}
```

### Обновление данных (SPA)

Все навигационные возможности собраны в одном хуке — `useNavigation()`:

```tsx
const nav = useNavigation()

nav.pathname // текущий путь
nav.params // динамические сегменты
nav.query // query-параметры
nav.route // конфиг маршрута (TustenClientRoute | null)
nav.pending // true, пока идёт переход (middleware + prefetch + commit)

await nav.push('/about')
await nav.replace('/about')
await nav.setQuery({ tab: 'users' }) // query как UI-состояние
await nav.reload()
```

`href(id, params)` собирает URL по id маршрута, `useQueryState()` держит таб или
модалку в URL, `useHistoryState()` отдаёт `key` / `idx` текущей записи history:

```tsx
import { href } from '@tusten/core'
import { useQueryState } from '@tusten/core/client'

const blogHref = href('blog', { slug: 'hello' })
const [tab, setTab] = useQueryState('tab', { defaultValue: 'all' })
```

`nav.reload()` перезапускает лоадеры текущего маршрута, **не перезагружая
браузер**: URL и history не меняются, root controller и layouts остаются
смонтированными.

```tsx
await nav.reload() // все лоадеры + свежие данные
await nav.reload({ global: false }) // только page-лоадеры
await nav.reload({ remount: true }) // перемонтировать страницу
```

`useRouter()`, `usePathname()`, `useParams()` и `useQuery()` остались как
deprecated-обёртки; `getRouter()` — для кода вне React.

Подробное руководство по навигации, `<Link>`, prefetch и `reload` —
[`docs/Router.md`](https://github.com/yartema/tusten-framework/blob/main/docs/Router.md).

| Опция        | По умолчанию | Что делает                                                             |
| ------------ | ------------ | ---------------------------------------------------------------------- |
| `global`     | `true`       | Перезапускает глобальные loader'ы (`defineGlobalLoader`)               |
| `cache`      | `false`      | `false` — сбрасывает клиентский кэш `Service`; `true` — разрешает кэш  |
| `remount`    | `false`      | `true` — новый `key` у шаблона страницы (локальный state сбрасывается) |
| `middleware` | `true`       | Прогоняет клиентскую middleware-цепочку                                |

Ошибка `reload` **не** заменяет страницу на `components.error`: пользователь
остаётся на текущей странице, ошибка уходит в dev-оверлей/лог, а Promise
реджектится. Если во время reload началась навигация — побеждает последняя
операция. До инициализации client-entry `reload()` делает полную перезагрузку.

### Индикатор загрузки

Новый экран рендерится в `startTransition`: пока грузятся данные и чанки,
пользователь остаётся на старой странице, а фреймворк сообщает о переходе через
`useNavigation().pending` или `useNavigationPending()`. Слайсы старой страницы
уничтожаются только после commit нового дерева — до этого момента она полностью
рабочая.

Готовая полоска сверху — `<NavigationProgress />`. Рендерится в root controller,
при SSR отдаётся невидимой (hydration не расходится), не перехватывает клики:

```tsx
import { NavigationProgress, type RootControllerProps } from '@tusten/core/client'

export function Root({ children }: RootControllerProps) {
    return (
        <div>
            <NavigationProgress />
            {children}
        </div>
    )
}
```

Пропсы: `color` (по умолчанию `#2563eb`), `height` (2 px), `delay` (мс — не
показывать для мгновенных переходов), `zIndex`.

### Каталог навигации

Пункты меню собираются из маршрутов: задайте `navigation` — маршрут попадёт в
`getNavigation()`. Ключи (`title`, `icon`, `order`, права) — прикладные.

```ts
// client/AboutPage/router.ts
export default defineRoute([
    {
        id: 'about',
        navigation: { title: 'О нас', order: 20 },
        // ...
    },
])
```

```tsx
import { getNavigation } from '@tusten/core'

const items = getNavigation() // [{ id: 'about', href: '/about', dynamic: false, title: 'О нас', order: 20 }]
```

- `getNavigation()` («какие пункты есть») — не `useNavigation()` («где я сейчас»).
  Работает и на клиенте, и в серверном JSON-RPC-обработчике: можно вернуть
  каталог (например, уже отфильтрованный по правам) с сервера через обычный
  `Service.call`.
- Статический маршрут получает `href` из пути; динамическому (`/blog/:id`) нужен
  явный `navigation.href`, иначе он отдаётся с `dynamic: true` без ссылки.
- Каталог возвращает все пункты: фильтрация по правам, сортировка и группировка
  остаются в приложении. Считайте фильтр в рендере, чтобы он обновился после
  логина.
- `navigation` должен быть JSON-safe (функции/`Date`/классы — ошибка сборки).
  Для чистых тестов и `sitemap.xml` есть `buildNavigation(routes)`.

Подробно — [`docs/Router.md`](https://github.com/yartema/tusten-framework/blob/main/docs/Router.md#каталог-навигации-getnavigation).

### JSON-RPC-объект

```ts
// server/users/Users.meta.ts
import { defineObject } from '@tusten/core/server'

export default defineObject({
    name: 'Users',
    comment: 'Пользователи',
    methods: [
        {
            name: 'Users.List',
            aliasName: 'Users.Query',
            comment: 'Список',
            params: [
                {
                    name: 'limit',
                    required: false,
                    type: { kind: 'integer', size: 64 },
                },
            ],
            result: { type: { kind: 'recordset', entity: 'User' } },
            before: async ({ state }) => {
                state.startedAt = Date.now()
            },
            after: async ({ durationMs }) => {
                console.log(`Users.List took ${durationMs}ms`)
            },
            handler: async ({ limit }, ctx) => {
                return ctx.db.users.findMany({ take: limit })
            },
        },
        {
            name: 'Users.Update',
            auth: true,
            comment: 'Обновить пользователя',
            params: [{ name: 'user', type: { kind: 'record', entity: 'User' } }],
            result: { type: { kind: 'record', entity: 'User' } },
            handler: async ({ user }, ctx) => {
                return ctx.db.users.update(user)
            },
        },
        {
            name: 'Users.Secret',
            isService: true,
            comment: 'Только через ctx.call',
            handler: async () => ({ secret: 42 }),
        },
    ],
})
```

`params`/`result` — JSON-safe описание с типами, `before`/`after` — хуки,
`isService` — метод только для `ctx.call`, `aliasName` — альтернативное имя.
Standard Schema (`params: v.object({...})`) поддерживается как legacy.
Прикладные поля добавляются через `meta` и module augmentation, прикладные
типы — через `RpcTypeExtensions` + `registerRpcType`. Подробно —
[`docs/RPC.md`](https://github.com/yartema/tusten-framework/blob/main/docs/RPC.md).

### Конфиг

```ts
// tusten.config.ts
import { defineConfig } from '@tusten/core'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
    ssr: true,
    client: {
        root: {
            component: 'Page/Controller:Root',
            container: {
                tag: 'div',
                id: 'app',
                attributes: { class: 'theme-default', 'data-qa': 'main-container' },
            },
        },
        // Статичные атрибуты <html>/<body> — в SSR-HTML ещё до гидрации.
        document: {
            html: { class: 'dark' },
            body: { class: 'antialiased' },
        },
        components: {
            error: 'components/ErrorBoundary:ErrorBoundary',
            loading: 'components/Loading:Loading',
            notFound: 'components/NotFound:NotFound',
        },
        // Заглушка SPA-шела до выполнения client.js: 'skeleton' (по умолчанию),
        // 'empty' или путь к компоненту ('components/Skeleton:Shell').
        spaShell: 'skeleton',
        css: ['styles/main.css'],
        // Глобальные фабрики: 'auto' — рекурсивный поиск *.loader.ts в clientDir.
        globalLoaders: 'auto',
    },
    server: {
        routes: 'server/api/routes.ts',
        plugins: 'server/plugins',
        rpc: { enabled: true, url: '/service' },
    },
    i18n: { key: 'lang', defaultLocale: 'ru', locales: ['ru', 'en'] },
    vite: { plugins: [tailwindcss()] },
})
```

Все пути в `client.*` (`components`, `root.component`, `root.container`, `css`, `globalLoaders`) — относительно `clientDir`, без `./`: `Page/Controller:Root`, `layouts/Main`. Старый вид с `./` поддерживается и нормализуется при загрузке конфига.

`client.globalLoaders` по умолчанию `'auto'`: `*.loader.ts` ищутся рекурсивно по `clientDir`, `router.ts` рядом не обязателен. Явный список (`['Page/Page']`, как `configLoader`) выключает скан и грузит только перечисленные модули.

`client.layouts` и `client.rootElement` **удалены**: если они есть в конфиге, загрузчик выведет предупреждение и проигнорирует их. Layout задаётся в `defineRoute`, контейнер — в `client.root.container`.

Полное описание всех полей, значений по умолчанию и ограничений —
[`docs/Config.md`](https://github.com/yartema/tusten-framework/blob/main/docs/Config.md).

### Статика и сжатие

```ts
export default defineConfig({
    // Каталог статики рядом с client/ и server/. false — отключить.
    publicDir: 'public',
    server: {
        // Сжатие включено по умолчанию; false — если сжимает прокси/CDN.
        compress: { threshold: 1024, encodings: ['br', 'gzip'], ssr: true },
    },
})
```

- **`public/`** отдаётся с корня сайта. В dev каталог обслуживает Vite, при сборке он копируется в `dist/client`, а prod-сервер раздаёт его ещё и из исходного пути — файл, добавленный без пересборки, тоже будет доступен. Entry-чанк и остальные ассеты хэшируются (`assets/<name>-<hash>.js`, `assets/<name>-<hash>.<ext>`) и получают `Cache-Control: public, max-age=31536000, immutable`; файлы из `public/` — `no-cache` (ревалидация после деплоя).
- **Предсжатие статики.** Сборка кладёт рядом с текстовыми файлами (`js`, `css`, `html`, `json`, `svg`, `xml`, `txt`, `map` — крупнее 1 КБ) готовые `.br` (brotli quality 11) и `.gz` (gzip level 9). Prod-сервер включает `@fastify/static.preCompressed: true` и отдаёт их по `Accept-Encoding` без сжатия на каждый запрос; `Vary: Accept-Encoding` выставляет сам плагин. Dev-режим не предсжимает — HMR важнее.
- **`server.compress`** по умолчанию включён: `@fastify/compress` сжимает `POST /service`, API-роуты и статику, а SSR-документ и готовые HTML-тела (SPA-shell, 404, страницы ошибок) — встроенный zlib-пайплайн, потому что SSR пишет в `reply.raw` в обход хуков Fastify. Кодировка выбирается по `Accept-Encoding`, `Vary: Accept-Encoding` добавляется к существующему `Vary` (i18n). `ssr: false` оставляет сжатие API/статики, но отключает сжатие SSR-стрима; `server.compress: false` выключает всё. Предсжатые `.br`/`.gz` и `@fastify/compress` не конфликтуют: уже сжатый ответ плагин не трогает.

### Изображения

`<Image>` резервирует место (`width`/`height`), по умолчанию грузится lazy и
умеет responsive-варианты. Оптимизация включается секцией `client.images` и
опциональным `sharp`:

```bash
pnpm add sharp
```

```ts
export default defineConfig({
    client: {
        images: { widths: [320, 640, 960, 1280, 1920], formats: ['avif', 'webp'], quality: 75 },
    },
})
```

```tsx
import { Image } from '@tusten/core/client'

;<Image
    src="/images/cover.jpg"
    alt="Обложка"
    width={1600}
    height={900}
    sizes="(min-width: 1024px) 50vw, 100vw"
    priority // LCP: eager + fetchpriority=high
/>
```

На сборке варианты (`-w320`, `-w640`, …) пишутся в `dist/client`, в dev
генерируются на лету. Без `client.images` компонент рендерит обычный `<img>` с
размерами и lazy-загрузкой. Подробно — [`docs/Images.md`](https://github.com/yartema/tusten-framework/blob/main/docs/Images.md).

### Импорты и общий код

Внутри `client/` и `server/` импорты указываются от корня **своей** папки:

```ts
// client/HomePage/View.tsx
import { Button } from 'components/Button'
import { usersService } from 'HomePage/Factories/usersList'
import type { UserInfo } from 'shared/users'
```

```ts
// server/app/App.meta.ts
import type { AppInfo } from 'shared/app'
```

Для этого у каждой стороны есть свой конфиг:

```json
// client/tsconfig.json и server/tsconfig.json
{
    "extends": "../tsconfig.json",
    "compilerOptions": {
        "baseUrl": ".",
        "paths": { "shared/*": ["../shared/*"] }
    },
    "include": ["**/*.ts", "**/*.tsx", "**/*.d.ts"]
}
```

Корневой `tsconfig.json` описывает только `tusten.config.ts`: не включайте в него `client/**`/`server/**` и не держите там `paths` — дочерние конфиги их наследуют, а значения считаются от их `baseUrl`.

`shared/` — общий код обеих сторон: типы и, при необходимости, константы/утилиты. Внутри `shared/` используйте относительные импорты: ближайший tsconfig для этих файлов — корневой. Клиентские общие компоненты держите в `client/components` (или `client/ui`), чтобы не смешивать их с `shared/`.

Границы:

- клиент не импортирует `server/` — в dev и на сборке это ловит Vite-плагин (`TustenError`);
- сервер не импортирует `client/` — это проверяется при `tusten dev` / `build` / `start` (для проектов с side-tsconfig);
- bare-импорт чужой стороны не резолвится: `baseUrl` стороны не знает чужую папку;
- общие изменяемые значения — через JSON-RPC (`Service.call`), а не импортом серверного кода.

`rootDir` в side-конфигах не задаётся: он несовместим с `shared/*.ts` (TypeScript `TS6059`). Поэтому относительные импорты `server → client` проверяет фреймворк, а не `tsc`.

`vite.resolve.tsconfigPaths` включён по умолчанию; выключить можно через `vite: { resolve: { tsconfigPaths: false } }`.

Старый вариант с алиасами `@/` → `client/` и `@server/` → `server/` остаётся для существующих проектов: он задаётся в корневом `tsconfig.json` и тоже включается `tsconfigPaths`. Side-конфиги его не наследуют, если задают свои `paths`.

> `baseUrl` имеет приоритет над npm-пакетами: папка `client/react` перебьёт пакет `react`. Не создавайте папки с именами зависимостей.

### i18n

Локализация клиентских модулей. Словари лежат рядом с модулем:

```
client/HomePage/lang/ru/ru.json   # основной язык — ключи (текст на исходном языке)
client/HomePage/lang/en/en.json
```

```ts
// tusten.config.ts
export default defineConfig({
    // key — имя cookie с выбранным языком; по умолчанию `lang`.
    i18n: { key: 'lang', defaultLocale: 'ru', locales: ['ru', 'en'] },
})
```

```tsx
import rk from 'i18n!HomePage'
import { template, getLocale, setLocale } from '@tusten/core/client'

rk('Помощь') // перевод из lang/<locale>/<locale>.json
rk('Помощь', 'Поддержка') // сначала ищется "Поддержка@@Помощь"
template(rk('Привет, {name}!'), { name }) // интерполяция
template(rk('{n, plural, one {# файл} few {# файла} other {# файлов}}'), { n })

getLocale() // текущая locale (string | undefined)
setLocale('en') // cookie (имя из `i18n.key`, по умолчанию `lang`) + перезагрузка страницы
```

- Нет словаря или ключа — возвращается исходный ключ, без ошибок. Битый JSON и нестроковое значение — ошибка сборки.
- `template()` — подмножество ICU: `{name}`, `plural` (`one` / `few` / `many` / `other`, `other` обязателен), точное `=N`, `#` → число. Экранирование — `\{`, `\}`, `\#`, `\\`.
- Locale: cookie `i18n.key` (по умолчанию `lang`) → `Accept-Language` (с учётом `q`, только из `locales`) → `defaultLocale`. На сервере locale хранится в `AsyncLocalStorage`, поэтому параллельные запросы не смешивают языки.
- Имя cookie валидируется при загрузке конфига (token по RFC 6265, обрезается по краям): пустая строка и недопустимые символы — `TustenError`. Миграция с beta.5: дефолт сменился с `tusten_locale` на `lang`; чтобы сохранить старое имя — `i18n: { key: 'tusten_locale', ... }`.
- SSR, SPA и 404 рендерят `<html lang="…">` с locale запроса; при выключенном i18n атрибут не выводится.
- Словари использованных модулей уходят в HTML вместе с SSR; при SPA-навигации догружаются отдельным чанком вместе с маршрутом.
- Синтаксис импорта — только `i18n!<Module>`; `i18n:<Module>` — внутренний virtual module. Типы подключаются через `@tusten/core/client` (или `@tusten/core/i18n`, если React не нужен).
- Тесты: в `vitest.config.ts` подключите `i18nTestPlugin()` из `@tusten/core/server` — `rk(key)` вернёт `key`.
- `tusten inspect` показывает модули, число ключей по locale и отсутствующие словари.

### Root controller

Компонент-оболочка приложения, которая рендерится **всегда**: SSR, гидрация, SPA-loading, ошибка и 404. Один раз на приложение — не нужно оборачивать каждый маршрут.

```ts
// tusten.config.ts
export default defineConfig({
    client: {
        root: {
            component: 'Page/Controller:Root',
            container: { tag: 'div', id: 'app' },
        },
    },
})
```

```tsx
// client/Page/Controller.tsx
import type { RootControllerProps } from '@tusten/core/client'

export function Root({ children, route, status }: RootControllerProps): JSX.Element {
    return (
        <AppProviders route={route}>
            <Header />
            {children}
            <Footer />
        </AppProviders>
    )
}
```

- Пропсы: `children` (layout chain или Loading/Error/NotFound), `route` (`TustenClientRoute | null`), `router`, `status` (`ready` / `loading` / `error` / `not-found`), `error`.
- `route` — одна и та же проекция на сервере и клиенте; для потомков есть `useRoute()`.
- `status` отражает состояние: initial SPA-prefetch (`loading`), ошибка навигации/prefetch (`error`), 404 (`not-found`).
- Корень не перемонтируется при SPA-навигации: контекст, тема и открытые меню живут. Страница перемонтируется при смене URL.
- Ошибки страницы рендерит `components.error` **внутри** корня; фатальные — dev-оверлей / prod-500.
- `route.layout` необязателен: без него маршрут наследует цепочку родителя (`parentId`) или рендерится без layout'ов. `client.layouts` больше нет — layout объявляется в `defineRoute`.
- `RootErrorBoundary` сбрасывает пойманную ошибку при навигации (`resetKey`).

### Layouts

Layout — это часть маршрута, как `template`. Глобального реестра `client.layouts` нет.

```ts
// client/HomePage/router.ts
export default defineRoute([{ id: 'home', index: true, layout: 'layouts/Main' /* ... */ }])
```

Семантика `route.layout`:

| Значение                            | Результат                                                     |
| ----------------------------------- | ------------------------------------------------------------- |
| `undefined`                         | наследуется цепочка родителя (`parentId`); у корневого — `[]` |
| `'layouts/Main'`                    | только этот layout (заменяет унаследованную цепочку)          |
| `['layouts/Main', 'layouts/Admin']` | явная вложенность root → leaf                                 |
| `false` или `[]`                    | без layout'ов (в том числе сброс унаследованного)             |

- Спека — путь относительно `clientDir` в формате `<file>:<export>` или `<file>` для default-export: `Page/Layout:Main`, `layouts/Main`.
- Общие layout'ы удобно держать в TS-константах (`export const MAIN_LAYOUT = 'layouts/Main'`), а не в конфиге.
- Дубликаты подряд удаляются: `['layouts/Main', 'layouts/Main']` → `['layouts/Main']`.

### Контейнер приложения

По умолчанию SSR отдаёт `<div id="root" data-tusten-root>`. Тег, id и атрибуты настраиваются в `client.root.container`:

```ts
// tusten.config.ts
export default defineConfig({
    client: {
        root: {
            container: {
                tag: 'app-root', // вместо div; можно любой обычный/custom-тег
                id: 'app', // по умолчанию 'root'; false — без id
                attributes: { class: 'app-shell', 'data-theme': 'light' },
            },
        },
    },
})
```

- `data-tusten-root` — служебный маркер: по нему клиент находит контейнер, поэтому менять `id` и `tag` безопасно.
- `attributes` принимает строки, числа и `true` (boolean-атрибут, например `hidden`). `false`/`undefined` пропускаются, `on*` запрещены — это статичный HTML, не обработчики.
- `id: false` убирает id; клиент всё равно найдёт контейнер по `data-tusten-root`.
- Совсем без элемента нельзя: React нужен контейнер для `hydrateRoot`/`createRoot`, а boot-скрипты живут в `<body>`. Но `tag: 'app-root'`/`section`/custom element убирает лишний `div`.

### Атрибуты `<html>` и `<body>`

Статичные атрибуты документа задаются в `client.document`:

```ts
// tusten.config.ts
export default defineConfig({
    client: {
        document: {
            html: { class: 'dark', 'data-theme': 'dark', dir: 'ltr' },
            body: { class: 'antialiased' },
        },
    },
})
```

- Пишутся в HTML сразу (SSR, SPA-shell, 404 и 500) — тема не мигает до гидрации, работает без JS.
- Валидация как у `container.attributes`: строки/числа/`true`, `false` пропускается, `on*` и невалидные имена — `TustenError`.
- `<html lang>` задаёт i18n (locale запроса); `document.html.lang` используется, только если i18n выключен.
- Во время SPA-навигации атрибуты не меняются: это статичный документ, а не состояние роутера.

### Глобальный `<head>`

Дефолтные favicon, ссылки, preload шрифтов и `noscript` для всего приложения задаются в `client.head`:

```ts
// tusten.config.ts
export default defineConfig({
    client: {
        head: {
            favicon: '/favicon.svg',
            links: [{ rel: 'manifest', href: '/manifest.json' }],
            fonts: [{ href: '/fonts/inter.woff2', type: 'font/woff2' }],
        },
    },
})
```

- Рендерится в SSR, SPA-shell и 404 с маркером `data-tusten-page-head`.
- Страница переопределяет дефолт через `metaConfig.head`: `favicon`/`noscript` заменяются, `links`/`fonts` дописываются после глобальных.
- `readMethod`/`getMetaCallback` получают последний приоритет: их `head` применяется поверх `metaConfig.head`.
- На SPA-переходах `applyPageMeta` заменяет page-теги, поэтому глобальные значения не «залипают» между страницами.

### Ошибки в браузере (dev)

В dev ошибка не теряется в консоли:

- **Падение SSR** — отдельная страница с описанием, стеком и code frame. Стек маппится по sourcemap (`vite.ssrFixStacktrace`), поэтому в кадрах исходные `.tsx`, а не результат трансформации; клик по кадру открывает файл в редакторе.
- **Ошибка после отправки shell** (стриминг) — ошибки собираются в HTML (`window.__TUSTEN_SSR_ERRORS__`) и показываются оверлеем поверх частично отрендеренной страницы.
- **Клиент** — оверлей с описанием, стеком, кнопкой «Скопировать» и переходом в редактор: гидрация, SPA-навигация, initial prefetch и ошибки, пойманные `RootErrorBoundary` (наличие fallback не скрывает баг).
- **SPA-навигация больше не «молчит»**: если `loadData` или чанк маршрута упали, рендерится `components.error`, а в dev дополнительно поднимается оверлей.

Оверлей — отдельная точка входа `@tusten/core/client/dev-overlay`: клиентский entry импортирует её только внутри `if (import.meta.env.DEV)`, поэтому в production-бандл её код не попадает.

В production:

- 500-страница без стека и путей, с коротким «Кодом ошибки»;
- тот же код пишется в лог — `[tusten] SSR error [1a2b3c4d]: …` — по нему находится конкретный запрос;
- фатальный сбой клиента в SPA (без SSR) показывает «Не удалось загрузить страницу. Обновите её» вместо пустого экрана.

---

## 🏗 Архитектура

```
┌─────────────────────── Браузер ───────────────────────┐
│                                                        │
│  client/*/router.ts ──► defineRoute([...])             │
│  client/*/Factories ──► getConfig → Service            │
│  client/*/view.tsx ───► useSlice / useNavigation / <Link>  │
│                         usePageMeta                    │
│                                                        │
└─────────────────┬──────────────────────────────────────┘
                  │ HTTP / WebSocket
                  ▼
┌────────────────── Fastify ────────────────────────────┐
│                                                        │
│  POST /service        ← JSON-RPC 2.0 (defineObject)    │
│  GET  /stomp          ← WebSocket (в планах)          │
│  GET  /api/*          ← defineServerRoutes            │
│  GET  /*              ← SSR / SPA HTML + meta         │
│                                                        │
│  ── при SSR: Service.call идёт через ALS executor ──   │
│     (прямой вызов handler'а из реестра, без HTTP)      │
│                                                        │
└────────────────────────────────────────────────────────┘
```

**Ключевые архитектурные решения:**

- **`loadData` изоморфный** — работает на сервере и клиенте, только `fetch('/api/...')` или `Service.call(...)`. Никаких прямых обращений к БД, никаких Server Actions.
- **JSON-RPC для чтения и мутаций** — единый протокол, типизация через Standard Schema, `ctx.call` для композиции методов.
- **`metaConfig` + `resolveMeta`** — meta резолвится **параллельно** с prefetch (`Promise.all`), поэтому SSR latency = max(prefetch, meta), не сумма.
- **SPA-переход атомарный** — page-слайсы новой страницы прогреваются в отдельном `SliceRegistry` и подменяют старые (`adoptPage`) только после успешных `loadData` + загрузки шаблона. Новое дерево рендерится в `startTransition`, а слайсы старой страницы уничтожаются после commit — до этого она остаётся рабочей. Ошибка → остаёмся на текущей странице с живыми слайсами; global-слайсы переживают переход.
- **i18n на SSR** — locale определяется по cookie / `Accept-Language`, словари реально использованных модулей встраиваются в HTML до `hydrateRoot`; `Vary: Accept-Language, Cookie` не даёт кэшу смешать языки.
- **Безопасные SSR-ответы** — `Cache-Control: no-store` на HTML, JSON-404 и редиректах; `Vary` учитывает `Accept` для контент-негоциации.
- **Быстрая доставка** — `modulepreload` для entry-чанка, чанка маршрута и слайсов; независимые фабрики, layout и Error-компонент грузятся параллельно; HTTP-ответы сжимаются по умолчанию (brotli/gzip), хэшированные ассеты кэшируются на год, статика ещё и предсжата на сборке.
- **Responsive-изображения** — `<Image>` с `width`/`height`, lazy по умолчанию, `priority` для LCP; с `client.images` и `sharp` — avif/webp-варианты и `srcset` на сборке и в dev.
- **`ctx.stomp.message(key, payload)`** — real-time push (в разработке).
- **Три реестра middleware** — не смешиваются, каждый со своим контекстом.
- **`@tusten/core` / `@tusten/core/server` / `@tusten/core/client`** — client-safe разделение, `@tusten/core` не тянет Node.
- **1147 unit-тестов** (Vitest, 78 файлов) — ядро покрыто на 90%+.

---

## 📂 Структура репозитория

```
tusten-framework/
├── packages/
│   └── tusten/                  # пакет @tusten/core
│       ├── src/
│       │   ├── index.ts         # @tusten/core (client-safe)
│       │   ├── server.ts        # @tusten/core/server (Node-only)
│       │   ├── client/          # @tusten/core/client (React, slices, hooks, i18n)
│       │   ├── shared/          # prefetch, meta-resolver, locale (изоморфный)
│       │   ├── server/          # Fastify, SSR, RPC, i18n (ALS)
│       │   ├── build/           # build pipeline
│       │   └── vite/            # Vite-плагин (virtual modules)
│       ├── types/               # ambient-типы i18n!*
│       ├── scripts/             # postbuild (d.ts для i18n)
│       ├── CHANGELOG.md         # история изменений (источник истины)
│       └── README.md            # генерируется из корневого (prepack)
│
├── examples/
│   └── basic/                   # демо на Tailwind v4
│       ├── client/              # Home / About / Blog / Admin, i18n (ru/en)
│       ├── server/              # API + JSON-RPC meta
│       └── tusten.config.ts
```

**Документация фреймворка** — [`README.md`](https://github.com/yartema/tusten-framework/blob/main/README.md) (этот файл). Там всё: API, схемы, подводные камни, roadmap.

---

## 🗺 Roadmap

### ✅ Готово

- **Phase 1** — SSR, SPA, prod build, CSS (Tailwind / per-component), enriched `_initState`
- **Phase 2** — `defineServerRoutes`, `defineServerPlugins`, 3 реестра middleware, `useRouter` / `<Link>`, JSON-RPC 2.0 (`/service`), `Service` с ALS executor
- **Phase 3** — динамические сегменты (`slug` / `path`), вложенные layouts по `parentId`, per-route `ssr: false`, error boundaries / loading / notFound
- **Phase 4** — `ctx.describe()` + прикладной `System.Describe`, рекурсивный CSS-scan, `devalue` (`Map` / `Date` / cyclic), cross-page кэш в `Service` (LRU, `cacheMaxEntries`)
- **Phase 5** — 425 unit-тестов (Vitest), GitHub Actions CI (`format:check` + `lint` + `typecheck` + `test`), Prettier + ESLint, публикация `@tusten/core@0.2.0-beta.4` в npm
- **Phase 6** — SEO / meta: `metaConfig` (статика), `readMethod` (JSON-RPC), `getMetaCallback` (функция), `usePageMeta` (client), `microdata` (JSON-LD), `resolveMeta` (SSR, параллельно с prefetch)
- **Phase 7** — i18n клиентских модулей (`i18n!<Module>`, словари по locale, `template()` с ICU-plural, SSR-гидрация без mismatch, locale в ALS) и доработка слайсов по мотивам DataEnv (`destroy` / `isDestroyed`, `_initState(result, config)`, сериализация `config`, мерж `setState`, `getDataFactoryArguments`, атомарный `adoptPage`), публикация `@tusten/core@0.2.0-beta.5` в npm
- **Phase 8** — `create-tusten-app`, каталог навигации (`getNavigation`), сжатие и предсжатие ответов, `publicDir`, хэшированные ассеты, `startTransition` + `pending`, алиасы из `tsconfig.json`, опциональный `prefetchConfig`; релиз `@tusten/core@0.2.0-beta.7` и `create-tusten-app@0.2.0-beta.7`
- **Phase 9** — Data-слой (`Record` / `RecordSet` / `DataSet` / `Query` / `Memory` / `Service`, `ListSlice` / `ItemSlice`, `useRecord` / `useRecordSet`), новый формат RPC-объектов и структурная валидация (`before` / `after`, alias'ы, `registerRpcType`), per-page `<head>` и `document`, `<Image>` с avif/webp, side-импорты и гард границ, `setQuery` / `useQueryState` / `useHistoryState` / `useActiveLink` / `href()`, алиасы маршрутов, заглушка SPA-шела; релиз `@tusten/core@0.2.0-beta.8` и `create-tusten-app@0.2.0-beta.8`

### 🚧 В разработке

- **STOMP-слой** — `ctx.stomp.message(key, payload)` + `useStomp(key, fn)` + автопереподключение (дизайн готов)

### 📋 Запланировано

- Пресеты (`defineConfig({ preset: 'tailwind' })`)
- Сайт документации (сам tusten на tusten)
- `tusten i18n extract` — скан `rk(...)` через TS AST и типизированные ключи
- `sliceExtraValues` / `loaderExtraValues` — реактивные связи между слайсами (DataEnv, P2)
- Тесты для `ssr-handler.ts`, `create-server.ts`, `vite/plugin.ts` (Vite mock + `inject`)
- Redis-adapter для STOMP (PM2 / cluster)
- Auto-invalidate при мутациях (`create`/`update`/`destroy` → сброс `List`)
- `@fastify/rate-limit` на `/service` + CSRF-защита
- Мемоизация `useParams` / `useQuery`
- Отмена SPA-перехода из клиентской middleware (`{ cancel: true }`) — guard «несохранённые изменения»
- Множественные `<meta>` с одинаковым `name` (Open Graph galleries)

### ❌ Не планируется

- **React Server Components** — осознанно. Другая архитектура, месяцы работы, ломает `Slice` / `loadData` / `defineObject`.
- **Server Actions** — осознанно. JSON-RPC + `Service.call` покрывает мутации.

---

## 🛠 Разработка

```bash
# Установка
pnpm install

# Проверки
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test

# Dev-сервер демо
pnpm dev:basic
TUSTEN_DEBUG=1 pnpm dev:basic      # + логи __ROOT_STATE_STR__

# Prod
pnpm build:basic
pnpm start:basic

# Дамп маршрутов и RPC-методов
pnpm inspect:basic

# Публикация
pnpm publish:alpha
pnpm publish:beta
pnpm publish:latest
```

### Требования

- **Node.js** ≥ 20
- **pnpm** ≥ 9 (через `corepack enable`)

### Стиль кода

- Весь код документирован JSDoc (`@param`, `@returns`, `@throws`).
- Framework `.tsx` — через `createElement`, не JSX (иначе jiti ломает classic runtime).
- User `.tsx` — обычный JSX через Vite.
- Не-тривиальная логика — inline-комментарии (почему, а не что).

### Подводные камни (для контрибьюторов)

Перед правкой `vite/plugin.ts` или `server/ssr-handler.ts` прочитайте раздел «Подводные камни» ниже. Особенно:

- `RootProvider` / `SliceRegistry` / `devalueParse` — **только** через `vite.ssrLoadModule` (dev) / `dist/server/entry.js` (prod).
- `@tusten/core` не должен тянуть Node-зависимости.
- После правок `plugin.ts` / `serialize.ts` — **всегда** `rm -rf examples/basic/node_modules/.vite`.
- Всё, что `create-server.ts` передаёт в Vite-плагин, должен передавать и `build-client.ts` / `build-server.ts` (иначе dev ≠ prod).
- Windows: `import(absolutePath)` требует `pathToFileURL()` — иначе `ERR_UNSUPPORTED_ESM_URL_SCHEME`.
- Тесты: мутации слайса (`slice.setState`, `registry.setPage`) после `render()` — только в `act()`.
- `resolveMeta` резолвится **параллельно** с `runPagePrefetch` (`Promise.all`) — не переделывать в sequential, это удвоит SSR latency.
- `getMetaCallback`-пути должны быть добавлены в `specToPath`/`allSsrSpecs` в Vite-плагине, иначе `resolveModule` их не найдёт.
- i18n-модули (`i18n!<Module>`, `i18n:<Module>`, `i18n-dict:*`) — только virtual modules Vite-плагина. В серверном коде и через jiti их импортировать нельзя.
- Locale SSR-запроса — только `AsyncLocalStorage`; глобальная переменная смешает языки параллельных запросов.
- `Vary: Accept-Language, Cookie` на SSR-ответах обязателен при включённом i18n, иначе кэш отдаст чужой язык.
- Пути модулей канонизируются через `realpathSync.native` (`resolveRealPath`): на Windows/macOS иначе HMR не видит правку при другом регистре в спеке (`'HomePage/view'` ↔ `View.tsx`).

---

## ❓ Зачем ещё один фреймворк

Потому что:

1. **Next.js тянет RSC и Server Actions** — мощно, но сложно. Если они не нужны, платите за них bundle size, когнитивной нагрузкой и временем сборки.
2. **Nuxt — Vue.** Отличный, но если вы на React — не подходит.
3. **Astro — контент-фреймворк.** Для дашбордов и админок неудобен.
4. **React Router 7 / Remix** — ментальная модель другая (loader'ы в route-модулях, actions, form-first). Не всем подходит.

**tusten** — для тех, кому нужен:

- **React 19 + Fastify + Vite** — три понятных инструмента, без магии.
- **JSON-RPC вместо REST** — типизированный, валидируемый, batch-friendly.
- **Изоморфный `loadData`** — один код на сервере и клиенте, только `fetch('/api/...')`.
- **`Slice` вместо Redux/Zustand** — встроенный, per-route, auto-destroy.
- **Client-safe разделение** — `@tusten/core` (pure), `@tusten/core/server` (Node), `@tusten/core/client` (React). Явно, без сюрпризов.
- **Контроль** — не «чёрный ящик», а ~8 000 строк читаемого TypeScript (ядро + тесты).

Если узнали себя — попробуйте демо.

---

## 🧪 Стабильность API

Фреймворк в статусе **beta**. Это значит:

### Что может измениться без предупреждения

- **Публичный API** — сигнатуры `defineRoute`, `defineGlobalLoader`, `defineObject`, `Service`, `Slice`, хуков (`useSlice`, `useNavigation`, `usePageMeta`), i18n (`rk`, `template`, `getLocale`, `setLocale`).
- **Формат конфига** (`tusten.config.ts`) — поля могут переименовываться, получать новые опции, менять дефолты; `i18n` тоже входит сюда.
- **Схема маршрута** (`TustenRoute`) — `path`, `slug`, `ssr`, `middleware`, `metaConfig`, `contentConfig` и т.д.
- **JSON-RPC** — wire-протокол, формат `ctx.describe()`, коды ошибок.
- **Meta**: `MetaTag`, `MetaResult`, `MetaConfig`, `PageMeta` — форма может расширяться.
- **Внутренние детали**, которые просачиваются наружу: `__ROOT_STATE_STR__`, `__ROOT_MIDDLEWARE__`, `__ROOT_I18N__`, `virtual:tusten/*`, `i18n:*` / `i18n-dict:*`, `dist/server/entry.js`.
- **Поведение** — например, дефолтный `cacheMaxEntries` в `Service` может измениться.

### Что стабилизируется раньше

- **`defineConfig`** — базовая структура (`ssr`, `client`, `server`) может изменится.
- **`defineRoute`** — структура маршрута (id, parentId, type, metaConfig) — фундаментальная.
- **`Slice` / `AbstractSlice`** — `hydrate(result, config)`, `state`, `setState`, `subscribe`, `destroy` — ядро реактивности.
- **`loadData(args, deps, ctx)`** — сигнатура.
- **`MetaTag`** — `{ name, content, attribute? }`.
- **i18n-контракт** — `rk(key, ctx?)` → `string`, `template(str, params, locale?)` → `string`, словари `lang/<locale>/<locale>.json`.

### Философия версионирования

- **`0.x.y` (alpha / beta)** — API стабилизируется, breaking changes возможны в минорных версиях, но редко.
- **`0.x.0`** — обязательно breaking changes (например, `0.2.0` → `0.3.0`).
- **`0.x.y` (patch)** — багфиксы, без breaking.
- **`1.0.0`** — первый стабильный релиз. После — semver: breaking changes только в мажорных версиях.

### Как отслеживать

- **GitHub Releases** — каждое изменение, помеченное `BREAKING` или `feat`.
- **[`packages/tusten/CHANGELOG.md`](https://github.com/yartema/tusten-framework/blob/main/packages/tusten/CHANGELOG.md)** — полная история изменений (Keep a Changelog + SemVer).
- **[`README.md`](https://github.com/yartema/tusten-framework/blob/main/README.md)** — актуальная документация.

### Если вы уже используете tusten

- **Читайте Release Notes** перед `pnpm update @tusten/core`.
- **Фиксируйте точную версию** в проде — `pnpm add @tusten/core@0.2.0-beta.8` (не `@beta`).
- **Пишите обёртки** над публичным API — если сигнатура изменится, поправите в одном месте.
- **Сообщайте о проблемах** — [Issues](https://github.com/yartema/tusten-framework/issues) помогают стабилизировать API раньше.

---

## 📄 Лицензия

[MIT](https://github.com/yartema/tusten-framework/blob/main/LICENSE) © 2026 yartema

---

## 🙏 Благодарности

- [React](https://react.dev) — UI, `renderToPipeableStream`, `hydrateRoot`
- [Fastify](https://fastify.dev) — HTTP-сервер
- [Vite](https://vitejs.dev) — сборщик и dev-сервер
- [devalue](https://github.com/Rich-Harris/devalue) — сериализация богатых типов
- [jiti](https://github.com/unjs/jiti) — загрузка `.ts` без сборки
- [Valibot](https://valibot.dev) — Standard Schema валидация (в демо)
