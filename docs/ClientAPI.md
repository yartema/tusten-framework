# Клиентский API tusten — справочник

Документ покрывает два client-safe entry point:

| Entry                 | Что внутри                                                            |
| --------------------- | --------------------------------------------------------------------- |
| `@tusten/core/client` | React API и клиентский рантайм: хуки, `<Link>`, `<Image>`, компоненты |
| `@tusten/core`        | Конфиг, маршруты, слайсы, JSON-RPC, prefetch, meta, утилиты и типы    |

```ts
import { useNavigation, useSlice, Link, Image, NavigationProgress } from '@tusten/core/client'
import { defineRoute, Service, Slice, getNavigation } from '@tusten/core'
```

Оба пакета можно импортировать в браузерный код. Node-only API
(`createServer`, `buildClient`, `defineObject`, RPC-типы) — только из
`@tusten/core/server`.

> Связанные руководства: [`Router.md`](Router.md) — навигация и `<Link>`,
> [`Slices.md`](Slices.md) — слайсы, [`Images.md`](Images.md) — `<Image>`,
> [`i18n.md`](i18n.md) — локализация, [`Config.md`](Config.md) — конфигурация.

## Содержание

- [Быстрый указатель](#быстрый-указатель)
- [Навигация](#навигация)
- [Слайсы](#слайсы)
- [Компоненты](#компоненты)
- [Layout](#layout)
- [Ошибки, загрузка и 404](#ошибки-загрузка-и-404)
- [Meta](#meta)
- [Сериализация](#сериализация)
- [i18n](#i18n)
- [Контекст и внутренние утилиты](#контекст-и-внутренние-утилиты)
- [Типы клиента](#типы-клиента)
- [`@tusten/core` — client-safe API](#tustencore--client-safe-api)
- [Типы `@tusten/core`](#типы-tustencore)
- [Три точки входа](#три-точки-входа)

## Быстрый указатель

| Категория    | Экспорты                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Навигация    | `useNavigation`, `useQueryState`, `useHistoryState`, `useActiveLink`, `getRouter`, `useRouter`†, `usePathname`†, `useParams`†, `useQuery`†, `useRoute` |
| Pending      | `useNavigationPending`, `isNavigationPending`, `subscribeNavigationPending`, `setNavigationPending` (внутр.)                                           |
| Слайсы       | `useSlice`, `useStrictSlice`, `useSliceRef`, `useSliceInternal` (внутр.)                                                                               |
| Данные       | `useRecord`, `useRecordSet`                                                                                                                            |
| Ссылки       | `Link`                                                                                                                                                 |
| Изображения  | `Image`                                                                                                                                                |
| Компоненты   | `NavigationProgress`, `RootErrorBoundary`, `RootLoading`, `RootNotFound`, `Outlet`, `RootProvider` (внутр.)                                            |
| Layout       | `renderLayoutChain` (внутр.), `OutletProvider` (внутр.)                                                                                                |
| Meta         | `usePageMeta`, `applyPageMeta`, `resetPageMeta` (внутр.)                                                                                               |
| Сериализация | `devalueParse`, `devalueStringify`                                                                                                                     |
| i18n         | `createRk`, `template`, `getLocale`, `setLocale`, `setLocaleResolver` (внутр.)                                                                         |
| i18n runtime | `initI18n` (внутр.), `loadRegisteredDictionaries` (внутр.), `getRegisteredDictionary` (внутр.), `setI18nUsageHook` (внутр.)                            |
| RPC-каркас   | `Remote` (заглушка, не для приложений)                                                                                                                 |
| Контекст     | `useResourceContext` (внутр.)                                                                                                                          |

`†` — deprecated, оставлено для совместимости. `(внутр.)` — экспортируется,
но предназначено для client-entry, SSR или тестов; прикладному коду обычно не
нужно.

### Быстрый указатель `@tusten/core`

| Категория   | Экспорты                                                                                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Конфиг      | `defineConfig`                                                                                                                                                                                         |
| Маршруты    | `defineRoute`, `computePath`, `matchRoute`, `href`, `buildHref`, `getRoutes`, `setRoutesCatalog` (внутр.), `toClientRoute`, `pickClientRoute`, `collectParentIds`, `buildClientRoutes`                 |
| Слайсы      | `AbstractSlice`, `Slice`, `ListSlice`, `ItemSlice`, `SliceRegistry`                                                                                                                                    |
| Data        | `Record`, `RecordSet`, `DataSet`, `Query`, `Memory`, `Field` + подклассы, `defineRecord`, `defineFunction`, `serializeValue`, `reviveValue`, `toPlainValue`, `isRecord`/`isRecordSet`/...              |
| JSON-RPC    | `Service`, `RpcError`, `TustenError`                                                                                                                                                                   |
| Prefetch    | `runPrefetch`, `runGlobalPrefetch`, `runPagePrefetch`                                                                                                                                                  |
| Meta        | `resolveMeta`                                                                                                                                                                                          |
| Навигация   | `buildNavigation`, `getNavigation`, `setNavigationCatalog` (внутр.)                                                                                                                                    |
| Изображения | `DEFAULT_IMAGE_*`, `imageVariantUrl`, `isOptimizableImageSrc`, `imageSourceFormat`, `imageMimeType` (внутр.), `parseImageVariantPath` (внутр.), `configureImages` (внутр.), `getImagesConfig` (внутр.) |
| Остальное   | `defineGlobalLoader`                                                                                                                                                                                   |

## Навигация

### `useNavigation()`

Главный хук навигации. Заменяет `useRouter` / `usePathname` / `useParams` /
`useQuery`.

```ts
const nav = useNavigation()

nav.pathname // текущий путь без query
nav.params // динамические сегменты
nav.query // Record<string, string>
nav.route // TustenClientRoute | null
nav.pending // true, пока идёт SPA-переход или reload
```

Методы:

| Метод              | Описание                                              |
| ------------------ | ----------------------------------------------------- |
| `push(path)`       | Перейти и добавить запись в history                   |
| `replace(path)`    | Перейти без записи в history                          |
| `back()`           | Вернуться назад                                       |
| `prefetch(path)`   | Прогреть данные и чанки маршрута без перехода         |
| `setQuery(patch)`  | Изменить query текущего URL (UI-состояние)            |
| `reload(options?)` | Перезапустить лоадеры текущего маршрута без смены URL |

`reload()`:

```ts
await nav.reload() // все лоадеры + свежие данные
await nav.reload({ global: false }) // только page-лоадеры
await nav.reload({ remount: true }) // перемонтировать страницу
await nav.reload({ cache: true }) // разрешить кэш Service
await nav.reload({ middleware: false }) // без клиентской middleware
```

Работает и вне `<RootProvider>`: `pathname` берётся из `window.location`,
`params` / `query` пустые, `route === null`, действия — из `getRouter()`.

### `useQueryState()`

```ts
const [tab, setTab] = useQueryState('tab', { defaultValue: 'all', reload: false })
setTab('users') // ?tab=users
setTab(undefined) // удалить параметр
```

`setQuery` / `useQueryState` меняют только query, не `pathname`; по умолчанию
история получает новую запись (`push`), лоадеры не перезапускаются. Полное
описание — [`Router.md`](Router.md#query-как-состояние-setquery-и-usequerystate).

### `useHistoryState()`

Возвращает `{ key, idx, routeId, path } | null` — служебное состояние текущей
записи history. На SSR и первом клиентском рендере `null` (hydration-safe).
`getHistoryState()` — то же без React.

### `useActiveLink()`

```ts
const active = useActiveLink('/admin', { match: 'prefix' })
```

Сравнивает только `pathname`; `query`/`hash` игнорируются, `/` не активен на
вложенных путях.

### `getRouter()`

Навигатор без React-контекста: для обработчиков, сервисов, таймеров и кода вне
компонентов.

```ts
import { getRouter } from '@tusten/core/client'

await getRouter().push('/about')
```

До инициализации client-entry работает fallback: `push` / `replace` / `reload`
перезагружают документ, `prefetch` — no-op.

### `useRoute()`

Публичный конфиг текущего маршрута (`TustenClientRoute | null`). Доступен в
root controller, layouts и страницах. На 404 и в error-состоянии — `null`.

```ts
const route = useRoute()
if (route?.metaConfig) {
    /* ... */
}
```

### `useRouter()` †

Устаревшая обёртка над `getRouter()`. Возвращает `TustenRouterApi`
(`push` / `replace` / `back` / `prefetch` / `reload`). Новый код — на
`useNavigation()`.

### `usePathname()` †

Устаревший хук текущего пути. Аналог `useNavigation().pathname`.

### `useParams()` †

Устаревший хук динамических сегментов. Аналог `useNavigation().params`.

### `useQuery()` †

Устаревший хук query-параметров. Аналог `useNavigation().query`.

### `useNavigationPending()`

`true` от старта SPA-перехода (middleware + prefetch + commit) до появления
нового дерева. На сервере всегда `false`.

```tsx
const pending = useNavigationPending()
return pending ? <Spinner /> : null
```

### `isNavigationPending()`

Синхронное чтение того же статуса вне React.

### `subscribeNavigationPending(listener)`

Подписка на изменение статуса. Возвращает функцию отписки. Нужна для
`useSyncExternalStore` или собственных индикаторов.

### `setNavigationPending(pending)` (внутр.)

Устанавливает статус перехода. Вызывается client-entry; прикладному коду не
нужен.

## Слайсы

### `useSlice(key)`

Подписка на state слайса. Возвращает инстанс слайса или `undefined`, если
слайса нет. Не бросает.

```tsx
const users = useSlice<UserListSlice>('UserList')
const state = users?.state
```

При смене инстанса (`adoptPage` / `adoptGlobal`) хук переподписывается.

### `useStrictSlice(key)`

То же, но слайс обязателен: бросает `TustenError`, если его нет. Удобно для
global-слайсов, объявленных в `dependencies`.

```tsx
const user = useStrictSlice<UserInfoSlice>('userInfo')
```

### `useSliceRef(key)`

Подписка только на присутствие слайса, без подписки на его `state`. Полезно,
когда нужны методы (`setState`, `reload`), но не значение.

### `useRecord(key)`

Подписка на live-`Record` из state слайса (например, `ItemSlice`). Возвращает
`undefined`, если слайса/записи нет.

```tsx
const user = useRecord<UserData>('user')

user?.set('name', 'Jane') // ре-рендер на мутацию записи
```

Ререндерит на `set`, `delete`, `undelete`, `acceptChanges`, `resetChanges`.

### `useRecordSet(key)`

Подписка на live-`RecordSet` (например, `ListSlice`). Ререндерит и на мутации
коллекции (`add`/`remove`/`setItems`/`setMetaData`), и на мутации записей через
forwarding (`records.at(0).set(...)`).

```tsx
const users = useRecordSet<UserData>('UserList')
users?.getItems().map((user) => <li key={user.id}>{user.name}</li>)
```

`useSlice` на мутации записи **не** ререндерит — это by design; для
`Record`/`RecordSet` используйте эти хуки.

### `useSliceInternal(key, options?)` (внутр.)

Низкоуровневая реализация хуков слайсов.

```ts
useSliceInternal<S>('UserList', {
    observeState: true, // false — не перерисовываться на setState
    strict: false, // true — бросить, если слайса нет
})
```

## Компоненты

### `<Link>`

SPA-ссылка с корректной обработкой браузерных кликов и prefetch.

```tsx
<Link href="/about" prefetch>
    О проекте
</Link>
```

| Проп        | Тип                 | По умолчанию | Описание                                      |
| ----------- | ------------------- | ------------ | --------------------------------------------- |
| `href`      | `string`            | —            | Целевой путь                                  |
| `children`  | `ReactNode`         | —            | Содержимое                                    |
| `prefetch`  | `boolean`           | `false`      | Прогрев по hover / touch / focus              |
| `className` | `string`            | —            | CSS-класс                                     |
| `target`    | `string`            | —            | `_blank` и другие значения не перехватываются |
| `download`  | `string \| boolean` | —            | Скачивание не перехватывается                 |
| `rel`       | `string`            | —            | Атрибут `<a rel>`                             |

Перехватывается только левый клик без модификаторов по внутреннему
path-absolute URL. Внешние ссылки, `mailto:`, `tel:`, `#hash`, `target` и
`download` уходят в браузер. Подробно — [`Router.md`](Router.md).

### `<Image>`

Responsive-изображение с обязательными размерами и lazy-загрузкой.

```tsx
<Image
    src="/images/cover.jpg"
    alt="Обложка"
    width={1600}
    height={900}
    sizes="(min-width: 1024px) 50vw, 100vw"
    priority
/>
```

Основные пропсы: `src`, `alt`, `width`, `height`, `sizes`, `priority`,
`loading`, `decoding`, `fetchPriority`, `className`, `style`. С включённым
`client.images` рендерит `<picture>` с avif/webp и `srcset`. Подробно —
[`Images.md`](Images.md).

### `<NavigationProgress>`

Готовая полоска загрузки сверху страницы. Рендерится в root controller и на SSR
невидима, поэтому гидрация не расходится.

```tsx
<NavigationProgress color="#2563eb" height={2} delay={150} />
```

| Проп        | Тип      | По умолчанию | Описание             |
| ----------- | -------- | ------------ | -------------------- |
| `color`     | `string` | `'#2563eb'`  | Цвет полоски         |
| `height`    | `number` | `2`          | Толщина, px          |
| `zIndex`    | `number` | `2147483000` | `z-index`            |
| `delay`     | `number` | `0`          | Задержка показа, мс  |
| `className` | `string` | —            | CSS-класс контейнера |

### `<RootProvider>` (внутр.)

Провайдер реестра слайсов, router и конфига маршрута. `router` — controlled
prop без внутреннего state. Обычно создаётся client-entry; прикладному коду
нужен для тестов или собственного рендера.

```tsx
<RootProvider sliceRegistry={registry} router={router} route={route}>
    {children}
</RootProvider>
```

### `<Outlet>`

Слот для дочернего контента во вложенных layouts. Альтернатива
`props.children`; оба варианта работают одновременно.

```tsx
export function MainLayout({ children }: { children?: ReactNode }) {
    return (
        <div>
            <Header />
            <Outlet />
            {children}
        </div>
    )
}
```

### `renderLayoutChain(page, layouts)` (внутр.)

Оборачивает страницу цепочкой layouts от root к leaf. Используется
client-entry и SSR; прикладному коду обычно не нужен.

### `OutletProvider` (внутр.)

Провайдер значения для `<Outlet>`. Внутренняя деталь `renderLayoutChain`.

## Ошибки, загрузка и 404

### `<RootErrorBoundary>`

Error Boundary фреймворка. Работает в SSR (`renderToPipeableStream`) и на
клиенте.

```tsx
<RootErrorBoundary fallback={ErrorPage} resetKey={nav.pathname}>
    {children}
</RootErrorBoundary>
```

| Проп       | Тип                               | Описание                                 |
| ---------- | --------------------------------- | ---------------------------------------- |
| `children` | `ReactNode`                       | Дерево страницы                          |
| `fallback` | `ComponentType<{ error: Error }>` | Свой экран ошибки                        |
| `resetKey` | `unknown`                         | Сброс ошибки при изменении (SPA-переход) |

### `<RootLoading>`

Дефолтный индикатор загрузки. Используется, если
`config.client.components.loading` не задан.

### `<RootNotFound>`

Дефолтная 404-страница. Используется, если
`config.client.components.notFound` не задан.

## Meta

### `usePageMeta(options)`

Динамическая meta для текущего компонента. Client-only: на SSR — no-op.

```ts
usePageMeta({
    title: 'Заголовок',
    meta: [{ name: 'description', content: 'Описание' }],
    microdata: { '@context': 'https://schema.org', '@type': 'Article' },
})
```

- `title` перезаписывает `document.title`.
- `meta[]` мержится по `name` (или `attribute`): совпало — перезапись, иначе —
  добавление.
- `microdata` заменяет все JSON-LD-блоки в `<head>`.

### `applyPageMeta(meta, baseDocument?)`

Применяет готовый `PageMeta` (из `resolveMeta`) к документу: `title`, `meta`,
JSON-LD, page-ссылки/шрифты и атрибуты `<html>`/`<body>`. Вызывается клиентским
entry на каждом SPA-переходе, `reload` и первом заходе без SSR.

```ts
import { applyPageMeta } from '@tusten/core/client'

applyPageMeta(meta, { html: { class: 'app' } })
```

- page-теги помечены `data-tusten-page-*` и заменяются целиком, поэтому теги
  предыдущей страницы не «залипают»;
- атрибуты страницы ложатся поверх `baseDocument`, `class` склеивается;
- `lang` не трогается — локалью владеет i18n;
- `head.noscript` на клиенте не обновляется (SPA-переход возможен только с JS).

`resetPageMeta()` сбрасывает запомненные page-атрибуты (тесты/повторная
инициализация).

## Сериализация

### `devalueParse(serialized, revivers?, options?)`

Разбирает строку, созданную `devalueStringify`. Понимает `Map`, `Set`, `Date`,
`BigInt`, `undefined`, `NaN`, циклические ссылки.

### `devalueStringify(value, reducers?, options?)`

Сериализует значение в JSON-совместимую строку для `devalueParse`.

```ts
const encoded = devalueStringify(new Map([['a', 1]]))
const decoded = devalueParse(encoded)
```

Это реэкспорт `devalue`; импортируйте только из `@tusten/core/client`, чтобы
сервер и клиент использовали одну версию пакета.

## i18n

### `createRk(moduleId, loaders)`

Создаёт функцию перевода `rk` с методами `load`, `seed`, `dictionary`.
Обычно не вызывается вручную: Vite-плагин генерирует `rk` для
`import rk from 'i18n!<Module>'`.

```ts
export interface RkFunction {
    (key: string, ctx?: string): string
    load(locale?: string): Promise<void>
    seed(locale: string, dict: I18nDictionary): void
    dictionary(locale: string): I18nDictionary | undefined
}
```

### `template(str, params?, locale?)`

ICU-подобная подстановка: `{name}`, plural-формы, `#`, экранирование.

```ts
template(rk('Привет, {name}!'), { name: 'Аня' })
template(rk('{n, plural, one {# файл} few {# файла} other {# файлов}}'), { n: 5 })
```

### `getLocale()`

Текущая locale или `undefined`, если резолвер её не знает.

### `setLocale(locale)`

Сохраняет язык в cookie и перезагружает страницу. Только браузер.

```ts
setLocale('en')
```

### `setLocaleResolver(fn)` (внутр.)

Задаёт источник текущей locale. Вызывается client-entry из данных SSR, чтобы
locale на сервере и клиенте совпадала (иначе hydration mismatch).

### `initI18n(bootstrap)` (внутр.)

Применяет `window.__ROOT_I18N__`: locale, cookieKey и словари. Вызывается
client-entry до `hydrateRoot`.

### `loadRegisteredDictionaries(locale?)` (внутр.)

Загружает словари всех зарегистрированных `i18n!<Module>` для locale.
Используется client-entry перед гидрацией/переходом.

### `getRegisteredDictionary(moduleId, locale)` (внутр.)

Копия загруженного словаря. Нужна SSR, чтобы встроить словарь в HTML.

### `setI18nUsageHook(hook)` (внутр.)

Ставит/снимает хук учёта использования `rk` на сервере. По нему SSR решает,
какие словари встроить в HTML.

## Контекст и внутренние утилиты

### `useResourceContext()` (внутр.)

Возвращает `{ sliceRegistry, router, route }`. Бросает `TustenError` вне
`<RootProvider>`. Для приложений обычно достаточно публичных хуков.

### `Remote<T>` (заглушка)

Абстрактный каркас CRUD-обёртки над JSON-RPC. Сейчас `_call()` бросает
`Remote: not implemented yet`. Не используйте в приложениях; для вызовов
сервера есть `Service` из `@tusten/core`.

## Типы клиента

Все типы импортируются с `import type` из `@tusten/core/client`:

| Тип                       | Что описывает                                               |
| ------------------------- | ----------------------------------------------------------- |
| `TustenContextValue`      | Значение контекста: `sliceRegistry`, `router`, `route`      |
| `RootProviderProps`       | Пропсы `<RootProvider>`                                     |
| `UseSliceInternalOptions` | `observeState` / `strict` для `useSliceInternal`            |
| `TustenRouterApi`         | `push` / `replace` / `back` / `prefetch` / `reload`         |
| `RouterReloadOptions`     | Опции `reload()`                                            |
| `TustenNavigation`        | Результат `useNavigation()`                                 |
| `NavigationProgressProps` | Пропсы `<NavigationProgress>`                               |
| `RootControllerProps`     | Пропсы root controller (`children`, `route`, `router`, …)   |
| `RootControllerStatus`    | `'ready' \| 'loading' \| 'error' \| 'not-found'`            |
| `LinkProps`               | Пропсы `<Link>`                                             |
| `ImageProps`              | Пропсы `<Image>`                                            |
| `RootErrorBoundaryProps`  | Пропсы `<RootErrorBoundary>`                                |
| `UsePageMetaOptions`      | Опции `usePageMeta`                                         |
| `RkFunction`              | Функция перевода и её методы `load` / `seed` / `dictionary` |
| `I18nDictionary`          | Словарь `ключ → перевод`                                    |
| `I18nLoader`              | Ленивый загрузчик словаря                                   |
| `TemplateParams`          | Параметры `template()`                                      |
| `LocaleResolver`          | `() => string \| undefined`                                 |
| `I18nBootstrap`           | Данные `window.__ROOT_I18N__`                               |

## `@tusten/core` — client-safe API

`@tusten/core` не тянет `node:*`, `jiti`, `fastify` и `vite`: его можно
импортировать и в браузерный бандл, и в серверный код. React-хуки и компоненты
живут только в `@tusten/core/client`.

### Конфиг и маршруты

#### `defineConfig(config)`

Типизированная обёртка для `tusten.config.ts`. Возвращает тот же объект,
никакой рантайм-магии.

```ts
export default defineConfig({
    ssr: true,
    client: { css: ['styles/main.css'] },
})
```

Сигнатура: `(config: TustenConfig) => TustenConfig`.

#### `defineRoute(routes)`

Типизированная обёртка над массивом маршрутов для `router.ts`. Возвращает тот
же массив.

```ts
export default defineRoute([
    {
        id: 'home',
        index: true,
        contentConfig: { workspaceConfig: { template: 'HomePage/View:View' } },
    },
])
```

Сигнатура: `(routes: TustenRoute[]) => TustenRoute[]`.

#### `href(id, params?, query?)`

Собирает URL по id маршрута из засеянного каталога. Тот же каталог, что у
`getNavigation()`, но по всем маршрутам, а не только opt-in пунктам.

```ts
import { href } from '@tusten/core'

href('user', { id: 42 }) // '/users/42'
href('doc', { guid: 'c065' }, { print: '1' }) // '/doc/c065?print=1'
```

Чистая версия без состояния — `buildHref(routes, id, params?, query?)`.
Неизвестный маршрут, лишний/отсутствующий/пустой параметр — `TustenError`.
Подробно — [`Router.md`](Router.md#href--url-по-id-маршрута).

#### `matchRoute(url, compiled)`

Матчит `pathname` по скомпилированным паттернам; возвращает
`{ routeId, params } | null`. Битый percent-encoding не бросает исключение,
а даёт `null` (404).

#### `defineGlobalLoader(map)`

Типизированная карта глобальных фабрик для `*.loader.ts`. Возвращает ту же
карту.

```ts
export default defineGlobalLoader({
    userInfo: { dataFactoryName: 'User/loaders/userInfo:UserInfoLoader' },
})
```

Сигнатура: `(map: FactoryMap) => FactoryMap`.

### Слайсы

#### `AbstractSlice<TState>`

Базовый реактивный store. Наследник реализует `_initState(result, config)`.
Обычно приложение наследуется от `Slice<TState>`.

| Метод / свойство           | Описание                                                         |
| -------------------------- | ---------------------------------------------------------------- |
| `state`                    | Текущее состояние; `undefined` до первого `hydrate` / `setState` |
| `hydrate(result, config?)` | Инициализация результатом `loadData`; повторный вызов — ошибка   |
| `setState(next)`           | Патч или функция-апдейтер; plain-объекты мержатся поверхностно   |
| `subscribe(listener)`      | Подписка; возвращает функцию отписки                             |
| `reset()`                  | Вернуться к состоянию первого `hydrate` / `setState`             |
| `destroy()`                | Очистить подписчиков и state; `setState` после — no-op           |
| `isDestroyed()`            | `true` после `destroy()`                                         |
| `getServerSnapshot()`      | Снимок для SSR (равен `state`)                                   |
| `getState()` †             | Устаревший алиас `state`                                         |
| `dispose()` †              | Устаревший алиас `destroy()`                                     |

`Slice<TState>` — готовая реализация: `_initState` возвращает результат
`loadData` как есть.

```ts
class UserListSlice extends Slice<User[]> {
    setUsers(users: User[]): void {
        this.setState(users)
    }
}
```

#### `SliceRegistry`

Реестр page- и global-слайсов. `get()` сначала ищет page, затем global.

| Метод                   | Описание                                                            |
| ----------------------- | ------------------------------------------------------------------- |
| `get(key)`              | Слайс или `undefined`                                               |
| `require(key)`          | Слайс; бросает `TustenError`, если его нет                          |
| `subscribeKey(key, cb)` | Подписка на появление/замену слайса по ключу; возвращает отписку    |
| `setPage(key, slice)`   | Зарегистрировать page-слайс; старый инстанс уничтожается            |
| `setGlobal(key, slice)` | Зарегистрировать global-слайс; старый инстанс уничтожается          |
| `disposePage()`         | Уничтожить все page-слайсы                                          |
| `adoptPage(source)`     | Атомарно перенести page-слайсы; возвращает `release()` после commit |
| `adoptGlobal(source)`   | Атомарно перенести global-слайсы; возвращает `release()`            |
| `disposeAll()`          | Уничтожить все слайсы                                               |

`adoptPage` / `adoptGlobal` не уничтожают вытесненные слайсы сразу: вызовите
возвращённую `release()` после commit нового дерева.

### JSON-RPC

#### `Service<T>`

Изоморфный клиент JSON-RPC 2.0 с TTL-кэшем и LRU на клиенте. На SSR использует
executor из `AsyncLocalStorage` и per-request кэш.

```ts
const users = new Service({ endpoint: 'Users', binding: { query: 'List' }, cache: 30_000 })

const list = await users.query(new Query().limit(10)) // DataSet
const user = await users.read(1) // Record
await users.call('Custom.Method', { id: 1 })
```

`ServiceOptions`:

| Опция             | Описание                                                  |
| ----------------- | --------------------------------------------------------- |
| `url`             | Endpoint; по умолчанию `/service`                         |
| `endpoint`        | Имя объекта (`Users`); подставляется в `endpoint.method`  |
| `method`          | Зарезервировано для call-style; сейчас используйте `call` |
| `binding`         | Маппинг CRUD → имя метода (`query → List`)                |
| `timeout`         | Зарезервировано; в текущей реализации не применяется      |
| `cache`           | TTL кэша по умолчанию, мс; не задан / `0` — кэш выключен  |
| `cacheMaxEntries` | Максимум записей LRU на клиенте; по умолчанию 500         |

Методы:

| Метод                               | Описание                                          |
| ----------------------------------- | ------------------------------------------------- |
| `call<T>(method, params?, opts?)`   | Вызов с кэшем; `opts.cache` переопределяет TTL    |
| `callRaw(method, params?)`          | Вызов без кэша; возвращает `Response`             |
| `query(query?, opts?)`              | Выборка → `DataSet` (`List` по умолчанию)         |
| `read(key, meta?, opts?)`           | Запись по ключу → `Record` (`Read` по умолчанию)  |
| `create(data?, meta?, opts?)`       | Создание → `Record` (`Create` по умолчанию)       |
| `update(data, meta?, opts?)`        | Сохранение → `DataSet \| void` (`Update`)         |
| `move(items, target, meta?, opts?)` | Перемещение → `void` (`Move` по умолчанию)        |
| `destroy(keys, meta?, opts?)`       | Удаление → `void` (`Delete` по умолчанию)         |
| `invalidate(method?, params?)`      | Сбросить кэш endpoint / метода / точечного вызова |
| `Service.invalidateAll()`           | Очистить весь клиентский кэш (статический)        |
| `Service.cacheSize()`               | Размер клиентского кэша (статический)             |

`query` по умолчанию отправляет аргументы списочного метода (`Filter`,
`Sorting`, `Navigation`, `AdditionalFields`); форму можно переопределить
`queryMapper`. `Service` и `Memory` реализуют общий `DataSource`.

#### `TustenError`

Базовый класс ошибок фреймворка: `new TustenError(message)`, `name ===
'TustenError'`.

#### `RpcError`

Наследует `TustenError`, бросается `Service.call` при JSON-RPC `error`.

| Свойство   | Описание                           |
| ---------- | ---------------------------------- |
| `rpcError` | Оригинальный `JsonRpcErrorPayload` |
| `code`     | Код JSON-RPC                       |
| `detail`   | Дополнительное описание            |
| `data`     | Дополнительные данные              |

### Prefetch

Функции prefetch-пайплайна. В приложении обычно достаточно `<Link prefetch>` и
`nav.prefetch()`; прямой вызов нужен для собственного рантайма и тестов.

#### `runPrefetch(ctx)`

Полный пайплайн: глобальные зависимости + page-фабрики.

```ts
const { states, slices } = await runPrefetch({
    route,
    globalRegistry,
    loadModule,
    registry,
    router,
})
```

#### `runGlobalPrefetch(ctx, opts?)`

Загружает глобальные зависимости маршрута
(`prefetchConfig.dependencies` и их зависимости).

- `opts.skipExisting` — пропустить слайсы, уже присутствующие в реестре.
- Возвращает `Map<name, state>`.

#### `runPagePrefetch(ctx, globalStates)`

Загружает page-фабрики из `configLoader`, учитывая `dependencies`.
Возвращает `{ states, slices }`.

### Meta

#### `resolveMeta(route, router, url, loadModule)`

Собирает meta маршрута: `readMethod` или `getMetaCallback`, затем мерж со
статикой `metaConfig`. Ошибка метода логируется и не роняет SSR.

```ts
const meta = await resolveMeta(route, router, url, loadModule)
// { title, meta: MetaTag[], microdata: Record<string, unknown>, document?, head? }
```

### Клиентская проекция маршрутов

Эти функции дают одну JSON-safe форму маршрута на сервере и клиенте — без
hydration mismatch.

#### `toClientRoute(route, context)`

Строит `TustenClientRoute`. `context`: `{ path, parentIds?, layoutChain? }`.

#### `pickClientRoute(route)`

Отрезает внутренние поля загрузчика (`templatePath`, `templateExport`) от
клиентской записи.

#### `collectParentIds(routeId, byId)`

Возвращает id предков от корня к родителю; защищено от циклов.

#### `buildClientRoutes(routeTree)`

Проецирует всё дерево маршрутов в массив `TustenClientRoute`.

### Каталог навигации

#### `buildNavigation(routes)`

Чистая функция: строит плоский каталог из `route.navigation` (opt-in). Возвращает
замороженные пункты.

#### `getNavigation()`

Каталог, засеянный client-entry / сервером. Не путать с `useNavigation()`:
первый отвечает «какие пункты есть», второй — «где я сейчас». Возвращает новый
массив; до сидинга — пустой.

#### `setNavigationCatalog(items)` (внутр.)

Засеивает каталог. Используется entry points и тестами.

### URL

#### `computePath(route, byId)`

Строит URL-паттерн маршрута: `route.path` как есть либо
`/<id-chain>[/<slug-сегменты>]`. Regex-сегменты отображаются как `:slug`,
`:slug1`, …

```ts
computePath(route, routeTree.byId) // '/blog/:slug'
```

### Изображения

Client-safe хелперы, которые использует `<Image>`. Обычно достаточно компонента и
`client.images`; прямой импорт нужен для собственных компонентов и инструментов.

| Экспорт                                    | Описание                                         |
| ------------------------------------------ | ------------------------------------------------ |
| `DEFAULT_IMAGE_WIDTHS`                     | `[320, 640, 960, 1280, 1920]`                    |
| `DEFAULT_IMAGE_FORMATS`                    | `['avif', 'webp']`                               |
| `DEFAULT_IMAGE_QUALITY`                    | `75`                                             |
| `isOptimizableImageSrc(src)`               | Можно ли строить варианты для URL                |
| `imageSourceFormat(ext)`                   | `'jpeg' \| 'png' \| 'webp' \| 'avif'` или `null` |
| `imageVariantUrl(src, width, format)`      | URL варианта (`/photo-w640.webp`) или `null`     |
| `imageMimeType(format)` (внутр.)           | MIME-тип формата                                 |
| `parseImageVariantPath(pathname)` (внутр.) | Разбор `/photo-w640.avif`                        |
| `configureImages(config)` (внутр.)         | Записать конфиг в `globalThis` до SSR/гидрации   |
| `getImagesConfig()` (внутр.)               | Прочитать текущий конфиг изображений             |

Подробно — [`Images.md`](Images.md).

## Типы `@tusten/core`

Все типы импортируются с `import type` из `@tusten/core`:

| Тип                                                                                                      | Что описывает                                              |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `TustenConfig`, `ResolvedTustenConfig`                                                                   | Конфиг `tusten.config.ts` и его нормализованная форма      |
| `TustenCompressConfig`, `TustenCompressEncoding`, `ResolvedCompressOptions`                              | Настройки сжатия HTTP-ответов                              |
| `TustenImagesConfig`, `ResolvedImagesConfig`, `TustenImageOutputFormat`                                  | Настройки оптимизации изображений                          |
| `ImageVariantRequest`, `TustenImageSourceFormat`                                                         | Разобранный URL варианта и формат исходника                |
| `TustenRootConfig`, `ResolvedRootConfig`                                                                 | `client.root`: root controller и контейнер                 |
| `TustenRootElementConfig`, `ResolvedRootElement`                                                         | Тег / id / атрибуты контейнера приложения                  |
| `TustenRoute`                                                                                            | Описание маршрута                                          |
| `TustenClientRoute`, `TustenClientRouter`                                                                | JSON-safe проекция маршрута и router-контекст клиента      |
| `TustenRouter`                                                                                           | Router-объект для `getConfig` / `loadData`                 |
| `RouteTree`                                                                                              | Построенное дерево маршрутов                               |
| `FactoryDef`, `FactoryMap`, `FactoryImplementation`                                                      | Фабрики данных: описание, карта и реализация               |
| `Manifest`, `ManifestEntry`, `ModuleKind`, `ScanResult`                                                  | Результаты сканирования и манифест                         |
| `HttpMethod`, `MiddlewareDef`                                                                            | HTTP-метод и описание middleware                           |
| `ServerRoute`, `ServerPluginDef`, `ServerPluginsOptions`                                                 | Описания API-роутов и Fastify-плагинов                     |
| `TustenRouteNavigation`, `TustenNavigationItem`                                                          | Payload `route.navigation` и пункт каталога                |
| `ServiceOptions`, `CrudOp`, `IBinding`                                                                   | Опции `Service`, CRUD-операции и маппинг методов           |
| `JsonRpcErrorPayload`                                                                                    | Формат JSON-RPC `error`                                    |
| `SliceListener`, `SlicePatch`, `SliceUpdater`                                                            | Слушатель, патч и функциональный апдейтер слайса           |
| `PrefetchContext`, `PrefetchRegistry`, `PrefetchResult`, `PrefetchSliceInfo`                             | Контекст и результат prefetch-пайплайна                    |
| `ClientRouteContext`                                                                                     | `path` / `parentIds` / `layoutChain` для проекции маршрута |
| `MetaTag`, `MetaResult`, `MetaConfig`, `PageMeta`, `PageHead`, `PageDocument`, `HeadLink`, `FontPreload` | SEO/`<head>`: тег, результат метода, конфиг и готовая meta |

## Три точки входа

| Entry                 | Для чего                                                                    | Ограничение                          |
| --------------------- | --------------------------------------------------------------------------- | ------------------------------------ |
| `@tusten/core`        | Конфиг, маршруты, слайсы, `Service`, prefetch, meta, утилиты, общие типы    | Не тянет Node — безопасен в браузере |
| `@tusten/core/client` | React: хуки, `<Link>`, `<Image>`, компоненты, i18n, `devalue`               | Только React-код                     |
| `@tusten/core/server` | `createServer`, `buildClient`, `defineObject`, RPC-типы, серверные loader'ы | Node-only, нельзя в клиентский бандл |
| `@tusten/core/i18n`   | Только типы для `i18n!<Module>`                                             | Types-only                           |

Если сомневаетесь, куда импортировать: `defineRoute` / `Slice` / `Service` —
из `@tusten/core`; `useNavigation` / `<Link>` / `<Image>` — из
`@tusten/core/client`; `defineObject` / `createServer` — из
`@tusten/core/server`.
