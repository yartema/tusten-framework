# Changelog

Все заметные изменения проекта **tusten**.
Формат — [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/), версии — [SemVer](https://semver.org/lang/ru/).
Breaking changes помечены **BREAKING**.

## [Unreleased]

## [0.2.0-beta.8] — 2026-12-06

### Added

- **`create-tusten-app` генерирует инструкции для ИИ-агентов.** Новый слой шаблона `agents` кладёт в проект `AGENTS.md` — правила и рабочие процессы для Claude Code, Cursor, Codex, OpenCode, GitHub Copilot и других агентов: три entry point, границы client/server, импорты стороны, маршруты и layouts, prefetch/фабрики/слайсы, Data-слой, JSON-RPC (`defineObject`, `Service`, `ctx.call`), навигация, meta, i18n, SSR-ограничения, рецепты («добавить страницу / RPC-метод / список / переводы») и таблица частых ошибок. `CLAUDE.md` — короткая точка входа со ссылкой на `AGENTS.md`. Содержимое подстраивается под выбранные опции: команды пакетного менеджера, наличие ESLint/Prettier, Tailwind и версия ядра. Новая опция `--agents` / `--no-agents` (по умолчанию включена) и вопрос в интерактивном режиме; README generated-проекта получает секцию про `AGENTS.md`. Затронуты `packages/create-tusten-app` (`src/options.ts`, `src/plan.ts`, `src/commands.ts`, `templates/basic/agents`) и тесты.
- **Новый формат описания RPC-объектов и методов + структурная валидация.** `defineObject` принимает `methods: RpcMethodDefinition[]` с полными именами (`Users.List`), `aliasName` (объекта и метода), `isService`, `comment`, docs-описанием `params: RpcParameterDoc[]` и `result: RpcResultDoc`, хуками `before`/`after` и JSON-safe `meta`. Типы (`RpcTypeDoc`: примитивы, `object`, `array`, `record`/`recordset`/`query`, `union`, `literal`, `enum`, `ref`) проверяют структуру параметров и оживляют live-сущности; ошибка — `-32602` с `path/code/expected/received`. `RpcRegistry` валидирует имена, alias-коллизии, `meta` на JSON-safety и незарегистрированные прикладные `kind`, резолвит alias'ы и закрывает `isService`-методы снаружи (в `ctx.call` они доступны). Хуки выполняются одинаково для `/service`, `ctx.call` и batch: `before` — в порядке объявления после auth/валидации, `after` — в обратном порядке как `finally`; ошибка `before`/`handler` приоритетнее ошибки `after`, `after` может изменить результат. `ctx.describe()` теперь отдаёт новый снимок (`name`, `aliasName`, `isService`, `comment`, `params`, `result`, `hooks`, `meta`) без handler'ов; страница `examples/basic/client/RpcPage` показывает объекты, параметры, дерево результата, service/hooks-бейджи, alias, поиск и generic `meta`. Расширение приложения — module augmentation `RpcObjectMeta`/`RpcMethodMeta`/`RpcTypeExtensions` и `registerRpcType({ kind, validate?, describe? })`; прикладной незарегистрированный тип — `TustenError` при загрузке `*.meta.ts`/старте. Legacy-формат (`methods: Record`, `description`, `internal`, Standard Schema в `params`) поддерживается; новые гайды — `docs/RPC.md`, обновлены `README.md`, `docs/Config.md`, `examples/basic` и шаблон `create-tusten-app`.
- **Data-слой: `Record`, `RecordSet`, `DataSet`, `Query`, `Memory`, `Service`.** Live-записи и коллекции поверх wire-формата (`_type`, `d`, `s`, `meta`, `f`/`n`/`del`/`i`): `toJSON()` — O(1), `getRawData()` — plain. `Field` (string/integer/real/boolean/date/uuid/object/array + alias'ы), change tracking, computed/instance-свойства, soft-delete. `DataSet` — транспортный контейнер с `getAll()` без `undefined`, `getRow()`/`getScalar()`; в `_state` не кладётся (`TustenError` с подсказкой). `Query` — операторы/сортировка/пагинация/`select`/`meta`, `toParams`/`toJSON` и `toListParams()` (`Filter`/`Sorting`/`Navigation`/`AdditionalFields` для списочного метода). `Memory`/`Service` — единый CRUD-контракт `query`/`read`/`create`/`update`/`move`/`destroy` (без суффиксов `...Set`/`...Record`), `wrapWire`, `toDataSet`, `update → acceptChanges`, `toJSON`/`fromWire`, кэш raw + оживление на чтении. Готовые `ListSlice`/`ItemSlice`, хуки `useRecord`/`useRecordSet`, бренды/guards вместо `instanceof`. JSON-RPC гоняет wire в обе стороны: `serializeValue`/`reviveValue` на клиенте, `toPlainValue → schema → reviveValue → handler → serializeValue` на сервере; `RpcError.is(code)`. State: `slice.getPlain()` → wire/`_type`-маркеры, клиент — `hydrateFromState` без `_initState`; функции в state — только `defineFunction`. Новый гайд — `docs/Data.md`; обновлены `docs/Factories.md`, `docs/Slices.md`, `README.md`, `examples/basic`.
- **Глобальный `<head>` приложения — `client.head`.** Секция `{ favicon?, links?, fonts?, noscript? }` задаёт дефолтные дополнения `<head>` для всех страниц и рендерится в SSR, SPA-shell и 404 с маркером `data-tusten-page-head`. Приоритет: `client.head` → `metaConfig.head` → `MetaResult` из `readMethod`/`getMetaCallback`; `links`/`fonts` конкатенируются, `favicon`/`noscript` переопределяются. На SPA-переходах `applyPageMeta` получает уже смерженный `head`, поэтому глобальные значения не остаются от прошлой страницы. Общий мерж — `core/head.ts` (`mergePageHead`), затронуты `types/config.ts`, `core/config.ts`, `core/meta-resolver.ts`, `server/ssr/page-data.ts`, `server/ssr-handler.ts`, `vite/plugin.ts`, `examples/basic` (+ `public/favicon.svg`).
- **Per-page `<head>` и атрибуты `<html>/<body>` + синхронизация на SPA-переходах.** `metaConfig.document` (`{ html?, body? }`) и `metaConfig.head` (`favicon`, `links: HeadLink[]`, `fonts: FontPreload[]`, `noscript`) описывают страницу; те же поля принимает `MetaResult` из `readMethod`/`getMetaCallback`, поэтому favicon/canonical/тему можно вычислить по URL. Атрибуты страницы ложатся поверх `client.document`, `class` склеивается; приоритеты `links`/`fonts` — конкатенация, `favicon`/`noscript` — метод важнее статики. SSR рендерит их в `<head>`/`<html>`/`<body>` с маркерами `data-tusten-page-*`, а `applyPageMeta` (`@tusten/core/client`) на каждом SPA-переходе, `reload` и первом SPA-заходе заменяет page-теги, JSON-LD, ссылки и снимает исчезнувшие атрибуты — раньше обновлялся только `document.title`. `lang` страница не трогает (владелец — i18n). Новые `core/document-attrs.ts` и `core/head.ts` — общий мерж для SSR и клиента; затронуты `types/meta.ts`, `core/meta-resolver.ts`, `server/ssr/html.ts`, `server/ssr-handler.ts`, `client/apply-page-meta.ts`, `vite/plugin.ts`.
- **Обратный роутинг `href(id, params?, query?)`.** Собирает URL по id маршрута из каталога (`setRoutesCatalog`, засеивается в client-entry и `create-server`), а не из хардкода путей. Параметры подставляются в `route.path` (regex-slug'и — `:slug` / `:slug1`), query — через `URLSearchParams`; неизвестный маршрут, лишний/отсутствующий/пустой параметр — `TustenError`. Чистая версия — `buildHref(routes, ...)`, каталог — `getRoutes()`. Затронуты `core/routes-catalog.ts` (новый), `core/client-route.ts`, `index.ts`, `server/create-server.ts`, `vite/plugin.ts`.
- **`nav.setQuery(patch, options?)` и `useQueryState(key, options?)`.** Query как UI-состояние: табы, фильтры, модалки. Патч мержится в текущий URL, `undefined`/`null` удаляют параметр; по умолчанию `history: 'push'` (back закрывает модалку) и `reload: false` (middleware/prefetch/adoptPage не запускаются, локальный state сохраняется). `reload: true` прогоняет обычный переход, чтобы `getConfig`/`loadData` увидели новый `router.query`. Новые `client/navigation/query.ts`, `client/hooks/useQueryState.ts`; `setQuery` добавлен в `TustenRouterApi` и fallback-навигатор.
- **`history.state` для навигации.** client-entry хранит `{ key, idx, routeId, path }` под ключом `tusten`; новые `useHistoryState()` (hydration-safe: на SSR и первом рендере `null`), `getHistoryState()`, `readHistoryState()`/`createHistoryState()`. Заодно исправлен `from` в клиентской middleware на `popstate` (раньше он совпадал с `to`, потому что `window.location` уже изменился) и сохраняются `idx`/`key` при back/forward.
- **`activeMatch` у `<Link>` и `useActiveLink()`.** `'exact'` (по умолчанию) или `'prefix'` для вложенных разделов; активная ссылка получает `data-active="true"` и `aria-current="page"`. `<Link>` больше не требует ручного `startsWith` в приложении.
- **Алиасы маршрутов.** `TustenRoute.aliases?: string[]` — дополнительные входящие URL-паттерны (`/d/:guid` рядом с `/doc/:guid`). Канонический URL остаётся `path` (его используют `href()` и `getNavigation()`), алиасы матчатся после всех канонических паттернов; имена параметров обязаны совпадать, дубли и regex-коллизии — `TustenError`.
- **Валидация URL-масок.** Дубли имён параметров в `path`/`slug` теперь `TustenError` (раньше последнее значение молча затирало предыдущее). `matchRoute` безопасно обрабатывает битый percent-encoding (возвращает `null`, а не 500), а `buildRouteTree` предупреждает, если динамический маршрут объявлен раньше статического и перекрывает его (`/blog/:slug` → `/blog/new`).
- **`Record.fromObject` и `RecordSet.fromArray`.** Статические фабрики для plain-данных: `Record.fromObject({ id: 1 })` строит live-`Record` с wire/auto-schema (на подклассе проставляет `_entity`), `RecordSet.fromArray([...], { record: User })` — live-`RecordSet` (с `_record`). Заменяют `new Record({ rawData })`/`new RecordSet({ rawData })` на сервере и клиенте; `examples/basic` показывает отправку обоих через `Service.call` в `Users.Save`, гайд — `docs/Data.md`, фикстуры — `examples/basic/wire`.

- **Заглушка SPA-шела (`client.spaShell`).** При `ssr: false`, `route.ssr: false` и `?noSSR=true` сервер больше не отдаёт пустой контейнер: по умолчанию в `#root` рендерится встроенный спиннер с инлайн-CSS в `<head>` (стили идут до CSS-ссылок, поэтому видны сразу), рядом — `<noscript>` с просьбой включить JavaScript. `'empty'` возвращает прежнее поведение, `spaShell: 'components/Skeleton:Shell'` (или `{ component, mode? }`) рендерит кастомный компонент через `renderToStaticMarkup` (путь от `clientDir`, `mode` — fallback при ошибке загрузки). Компонент попадает в клиентский и SSR-бандлы, его CSS подключается в SPA-шелле; на SSR-страницах — нет. Затронуты `types/config.ts`, `core/config.ts`, `server/ssr/spa-shell.ts`, новый `server/ssr/spa-placeholder.ts`, `server/ssr-handler.ts`, `server/ssr/html.ts`, `server/ssr/assets/links.ts` и `vite/plugin.ts`.
- **`client.globalLoaders` — `'auto' | string[]`.** Источник глобальных фабрик. По умолчанию `'auto'`: рекурсивный скан `clientDir` по `*.loader.ts` / `*.loader.js`, как раньше — `router.ts` рядом не нужен, загрузчик может жить в модуле без страницы (`client/Page/Page.loader.ts`). Массив включает строгий режим: грузятся только перечисленные модули, скан выключен. Спеки задаются как `configLoader` маршрута — от `clientDir`, без расширения и `<export>` (`['Page/Page', 'User/User']`): `Page/Page` находит и `Page/Page.ts`, и `Page/Page.loader.ts`. Неразрешимая спека — `TustenError` при старте со списком кандидатов. Пустой массив, абсолютные пути, `..` и `<file>:<export>` запрещены; дубликаты нормализуются. Затрагивает `core/scanner.ts` (`scan(..., { globalLoaders })`), `core/config.ts`, `cli.ts` и тип `ResolvedTustenConfig.client`.
- **`client.document` — статичные атрибуты `<html>` и `<body>`.** Секция `{ html?, body? }` пишет атрибуты в SSR, SPA-shell, 404 и страницы ошибок до гидрации: тема (`class="dark"`), `data-*`, `dir`, `style`. Валидация как у `client.root.container.attributes` (строки/числа/`true`, `false` пропускается, `on*` и невалидные имена — `TustenError`), порядок атрибутов детерминирован. `<html lang>` по-прежнему задаёт i18n по locale запроса; `document.html.lang` — fallback, когда i18n выключен.
- **`<Link prefetch>` прогревает данные на мобильных и с клавиатуры.** Кроме `mouseenter`, prefetch срабатывает по `touchstart` и `focus`; повторные события для того же `href` игнорируются, поэтому прогрев выполняется один раз. `<Link>` получил пропсы `target`, `download` и `rel`.
- **`<Image>` и оптимизация изображений.** Новый клиентский компонент `Image` (`@tusten/core/client`) требует `width`/`height`, по умолчанию ставит `loading="lazy"` + `decoding="async"`, а `priority` включает `eager` и `fetchpriority="high"`. Секция `client.images` (`widths`, `formats`, `quality`, по умолчанию `[320, 640, 960, 1280, 1920]`, `['avif', 'webp']`, `75`) включает responsive-варианты: `tusten build` генерирует `-w<width>` рядом с исходниками в `dist/client`, dev-middleware делает то же на лету. `<Image>` собирает `<picture>` с avif/webp-источниками и `srcset` с fallback в исходном формате; без секции конфига рендерится обычный `<img>`. `sharp` — опциональный peer; если оптимизация включена, а пакета нет, сборка падает с понятной ошибкой, dev отдаёт оригиналы. Конфигурация кладётся в `globalThis` до SSR/гидрации, поэтому srcset на сервере и клиенте совпадает.
- **Импорты без префиксов внутри `client/` и `server/`.** Внутри стороны пути считаются от её корня: `Page/Factories/appInfo`, `User/loaders/userInfo`, `app/App.meta` — без `@/`, `@server/` и `../`. Работает через `client/tsconfig.json` / `server/tsconfig.json` (`baseUrl: "."`), ближайший tsconfig в Vite и `createSideJiti`/`createJitiForFile` в jiti. `shared/` доступен обеим сторонам (`paths: { "shared/*": ["../shared/*"] }`) и может содержать не только типы, но и константы/утилиты; `rootDir` в side-конфигах не задаётся, иначе `shared/*.ts` даёт `TS6059`. Старые проекты без side-конфигов продолжают работать на корневом `tsconfig.json`.
- **Гард границ client/server.** Vite-плагин не даёт клиентскому модулю импортировать серверный относительным или корневым путём (`vite/boundary.ts`, `TustenError` в dev, `buildClient`, `buildServer` и `vite.ssrLoadModule`). Обратное направление (`server → client`) проверяется перед `dev`/`build`/`start` (`utils/side-boundary.ts`) — только для проектов с side-tsconfig, чтобы не ломать старые.

### Breaking

- **`RpcMethodDescription.name` в `ctx.describe()` — полное имя (`Users.List`), а не короткое (`List`).** Короткое имя по-прежнему доступно как `methodName` в реестре; в снимке для обратной совместимости остаются deprecated `fullName`, `description`, `hasParams`, `internal` и `auth`, но новый код должен использовать `name`, `comment`, `params.length > 0`, `isService` и `hooks`. Legacy-формат объектов (`methods: Record`, `description`, `internal`, Standard Schema) продолжает работать.
- **Удалён встроенный `System.Describe` и опция `server.rpc.describe`.** Framework больше не регистрирует RPC-методов «из коробки»: `System.Describe` (как и любой служебный метод) объявляется приложением в `server/*.meta.ts`. В handler'е доступен `ctx.describe()` — снимок реестра с объектами, методами, описаниями, `hasParams`, `auth`, `internal` и `meta`.
- **CRUD-методы источника данных: `query`/`read`/`create`/`update`/`move`/`destroy`.** Удалены суффиксные `querySet`/`readSet`/`readRecord`/`createSet`/`createRecord`/`updateRecord`/`destroyRecord` и `callSet`: канонические имена совпадают с `Types/source/ICrud` (+ `move`). `query` возвращает `DataSet`, `read`/`create` — live-`Record`, `update` — `DataSet | void`, `move`/`destroy` — `void`. `Service.query` по умолчанию отправляет аргументы списочного метода (`Filter`, `Sorting`, `Navigation`, `AdditionalFields`), а не `{ filter, orderBy, limit, offset, meta }`; для старой формы задайте `queryMapper: (query) => query.toParams()`.
- **`__ROOT_STATE_STR__.version = 2`.** В `state` теперь едет `slice.getPlain()` (wire/`_type`-маркеры), а не результат `loadData`; клиент вызывает `hydrateFromState` и **не** повторяет `_initState`. Снимки `version: 1` отклоняются с понятной ошибкой. `DataSet` в `_state` — `TustenError` (верните `result.getAll()`/`result.getRow()`), сырой wire после `_initState` в `hydrate` — тоже ошибка. Функции в state/JSON-RPC допустимы только через `defineFunction`.
- **Корневой `tsconfig.json` — только для `tusten.config.ts`.** Убраны `include` с `client/**` / `server/**` и алиасы `@/*` / `@server/*` из шаблонов и примеров: стороны описываются своими конфигами, `paths` корневого конфига в side-конфиги не наследуются (значения считаются от другого `baseUrl`). Если проект уже использует `@/` / `@server/`, оставьте их в корневом конфиге как раньше — fallback сохранён.
- **`create-tusten-app`: `typecheck` — `tsc -p client && tsc -p server`.** В шаблоне появились `client/tsconfig.json`, `server/tsconfig.json` и `shared/app.ts`; `AppInfo` больше не дублируется в клиенте и сервере.

### Changed

- **`vite.resolve.tsconfigPaths` включён по умолчанию.** Vite, `buildClient`, `buildServer` и dev-сервер читают `baseUrl`/`paths` из ближайшего `tsconfig.json` без явной настройки; выключить можно через `vite.resolve.tsconfigPaths: false`. Это нужно для side-импортов (`Page/...`, `shared/...`).
- **`examples/basic` переведён на side-импорты.** `client/tsconfig.json`, `server/tsconfig.json`, `shared/users.ts` (типы `User`/`UserInfo`/`UserListState` + `DEFAULT_USERS_LIMIT`/`makeUser`), импорты от корня стороны; клиентские общие компоненты перенесены из `client/shared` в `client/components`, чтобы `shared/` остался общим для обеих сторон. Добавлен `typecheck`.
- **`create-tusten-app` обновлён под side-импорты.** В шаблоне `shared/app.ts` (`AppInfo` + `APP_STACK`), `client/tsconfig.json`, `server/tsconfig.json`, импорт `Page/Factories/appInfo`; README описывает границы и `shared/` со значениями.
- **`docs/ClientAPI.md` — справочник клиентского API.** Полный список экспортов `@tusten/core/client` (хуки, компоненты, навигация, i18n, сериализация, типы) и client-safe API `@tusten/core` (`defineConfig`, `defineRoute`, `Slice`/`SliceRegistry`, `Service`, prefetch, meta, утилиты маршрутов и изображений). Пометки deprecated/internal и таблица трёх entry points.

### Fixed

- **`<Link>` больше не ломает браузерные переходы.** SPA-перехват выполняется только для левого клика без модификаторов по внутреннему path-absolute `href`: средняя кнопка, `Ctrl`/`Cmd`/`Shift`/`Alt`, `target` (кроме `_self`), `download`, внешние схемы (`mailto:`, `tel:`, `javascript:`, `//host`) и hash-якоря уходят в браузер штатно.

### Published

- `@tusten/core@0.2.0-beta.8` в npm (`beta` / `latest`).
- `create-tusten-app@0.2.0-beta.8` в npm (`latest` / `beta`).

## [0.2.0-beta.7] — 2026-11-19

### Added

- **Каталог навигации из дерева маршрутов.** Поле `route.navigation` (opt-in) помечает маршрут пунктом меню; `getNavigation()` возвращает плоский каталог (`id`, `href`, `parentId`, `dynamic`, `slug` + прикладные ключи), `buildNavigation(routes)` — то же без состояния (тесты, `sitemap.xml`). `href` для статического маршрута берётся из пути, явный `navigation.href` побеждает, динамический маршрут без явного `href` отдаётся с `dynamic: true` без ссылки. Ключи (`title`, `icon`, `order`, права) — приложение через module augmentation `TustenRouteNavigation`; значения проверяются на JSON-safety в `buildRouteTree`. Каталог статичен, засеивается в `globalThis` в client-entry и `create-server`, в `__ROOT_STATE_STR__` не попадает. `getNavigation()` импортируется из client-safe `@tusten/core`, поэтому работает и на клиенте, и в кастомном JSON-RPC-обработчике: сервер может вернуть каталог (при необходимости отфильтрованный по правам/`ctx`) клиенту обычным `Service.call`.
- **Сжатие HTTP-ответов включено по умолчанию (brotli + gzip).** `@fastify/compress` сжимает `POST /service`, API-роуты и статику; SSR-документ и готовые HTML-тела (SPA-shell, 404, страницы ошибок) сжимаются встроенным zlib-пайплайном, потому что SSR пишет в `reply.raw` в обход хуков Fastify. Кодировка выбирается по `Accept-Encoding`, `Vary: Accept-Encoding` мёржится с i18n-значением. Новый конфиг `server.compress?: false | { threshold?, encodings?, ssr? }`; `false` полностью выключает сжатие (когда сжимает прокси/CDN), `ssr: false` — только стримируемый HTML.
- **`publicDir`** — каталог статики рядом с `client/` и `server/` (по умолчанию `public`, `false` — отключить). Vite обслуживает его в dev и копирует в `dist/client` на сборке; prod-сервер дополнительно читает исходный каталог через `@fastify/static` (артефакты сборки имеют приоритет). Хэшированные чанки/ассеты (включая entry) получают `Cache-Control: public, max-age=31536000, immutable`, файлы из `public/` — `no-cache`.
- **Хэшированные имена ассетов и `immutable`.** Entry-чанк клиента, чанки и CSS получают хэш в имени (`assets/client-entry-<hash>.js`, `assets/<name>-<hash>.js`, `assets/<name>-<hash>.css`) и отдаются с `Cache-Control: public, max-age=31536000, immutable`. URL entry для `<script type="module">` берётся из Vite manifest (`findClientEntryFile`), поэтому деплой не требует правок в шаблоне; файлы из `public/` по-прежнему `no-cache`.
- **Предсжатие статики (Brotli + Gzip).** `buildClient` после записи бандла создаёт рядом с текстовыми файлами (`js`, `css`, `html`, `json`, `svg`, `xml`, `txt`, `map` — крупнее 1 КБ) `.br` (brotli quality 11) и `.gz` (gzip level 9). Prod-сервер включает `@fastify/static.preCompressed: true`: отдача по `Accept-Encoding` без CPU на каждый запрос, с автоматическим `Vary: Accept-Encoding` и откатом на несжатый файл. Утилита — `precompressAssets(dir, options)` в `build/precompress.ts`.
- **`startTransition` при SPA-переходе и публичный `pending`.** Новое дерево рендерится в transition: старая страница остаётся на месте, пока грузятся данные и чанки. `useNavigation()` получил `pending`, добавлены `useNavigationPending()`, `isNavigationPending()`, `subscribeNavigationPending()`, `setNavigationPending()` и готовая полоска `<NavigationProgress />` (рендерится в root controller, при SSR невидима, клики не перехватывает).
- **`create-tusten-app`** — скаффолдер новых приложений (`npm create tusten-app@latest my-app`). Один шаблон `basic`, вопросы про Tailwind / ESLint / Prettier, выбор пакетного менеджера (pnpm по умолчанию), установка зависимостей и `git init` по желанию. Версии `@tusten/core` и его peer-зависимостей берутся из `packages/tusten/package.json` при сборке скаффолдера. В шаблоне **JSON-RPC включён по умолчанию**: объект `App` (`server/app/App.meta.ts`), клиентский вызов через `Service` (`client/Page/Factories/appInfo.ts`) и SSR-prefetch данных, плюс `public/` и сжатие ответов. Опубликован как `create-tusten-app@0.2.0-beta.7` (`latest` / `beta`).
- **Алиасы из `tsconfig.json` работают и на сервере.** Загрузчики на jiti (`tusten.config.ts`, `router.ts`, `*.loader.ts`, server routes/plugins/middleware, RPC-объекты, `configLoader` маршрутов) читают `compilerOptions.paths` через `createProjectJiti`, поэтому `@/…` и `@server/…` резолвятся одинаково в редакторе, `tsc`, Vite и Node. В Vite пути включаются опцией `vite.resolve.tsconfigPaths`; скаффолдер создаёт `paths` для `client/` и `server/`.

### Breaking

- **`SliceRegistry.adoptPage()` / `adoptGlobal()` больше не уничтожают вытесненные слайсы сразу.** Они возвращают идемпотентную `release()`-функцию: client-entry вызывает её после commit нового дерева (`startTransition`), иначе старая страница осталась бы смонтированной с уничтоженными слайсами. Прямые вызовы, которые игнорировали возвращаемое значение, должны вызывать `release()` самостоятельно — иначе слайсы утекут до `dispose*`.
- **`@tusten/core/client` больше не реэкспортирует core API.** Убран `export * from '..'`: клиентский entry содержит только React API и клиентский рантайм (`RootProvider`, хуки, `Link`, `Outlet`, `Remote`, `RootErrorBoundary`/`RootLoading`/`RootNotFound`, i18n, `devalueParse`/`devalueStringify`). `defineConfig`, `defineRoute`, `defineGlobalLoader`, `Slice`, `AbstractSlice`, `SliceRegistry`, `Service`, `TustenError`, `RpcError`, `runGlobalPrefetch`/`runPagePrefetch`/`runPrefetch`, `computePath`, `resolveMeta`, `toClientRoute`/`pickClientRoute`/`collectParentIds` и общие типы импортируются из `@tusten/core`.
- **Из `@tusten/core/server` убраны дубли core-экспортов.** `TustenError`, `RpcError`, `runPrefetch`, `runGlobalPrefetch`, `runPagePrefetch` и типы prefetch остаются только в `@tusten/core`; `server/prefetch.ts` удалён. Серверный entry — только Node-only API.
- **RPC-типы — только в `@tusten/core/server`.** `RpcContext`, `RpcOptions`, `ResolvedRpcOptions`, `RpcObjectDefinition`, `RpcMethodDefinition`, `RpcParamsSchema`, `AuthRequirement`, `RpcExecutor`, `StandardSchemaV1` больше не экспортируются из `@tusten/core`.
- **`registerServerPlugins(fastify, plugins, projectDir)`** — третий аргумент обязателен: без корня проекта jiti не находит `tsconfig.json` и не применяет `paths`.

### Changed

- **Пользовательская документация по данным.** `docs/Factories.md` — фабрики, аргументы, зависимости, `Service`, SSR/SPA-пайплайн; `docs/Slices.md` — слайсы, `setState`, хуки, жизненный цикл, сериализация и `SliceRegistry`. Ссылки добавлены в `README.md` и `docs/Router.md`.
- **Пользовательская документация по конфигурации.** `docs/Config.md` — `defineConfig`, все секции `tusten.config.ts`, значения по умолчанию, пути, рецепты и ограничения. Ссылка добавлена в раздел «Конфиг» корневого `README.md`.
- **`dist/server` больше не содержит копию `public/`.** SSR-сборка запускается с `publicDir: false`: статика копируется один раз в `dist/client`, а SSR-бандл не раздувается.
- **`defineRoute`: обязательны только `id` и `contentConfig.workspaceConfig.template`.** `prefetchConfig` стал опциональным: без него у страницы нет page-слайсов, `configLoader` не грузится ни на сервере, ни на клиенте, а в `__ROOT_STATE_STR__` едут только глобальные слайсы. Глобальные слайсы и `*.loader.ts` тоже необязательны: проект с одной страницей без единого загрузчика собирается и рендерится, `globalRegistry` пустой. Затронуты `runPagePrefetch`, манифест, Vite-плагин и сбор фабрик.

### Fixed

- **Конфиг без `export default` больше не игнорируется молча.** `jiti` с `interopDefault` на модуле без экспортов возвращает `{ default: {} }`, и `loadConfig` принимал пустой объект за валидный конфиг: сервер стартовал на дефолтах, пропадали `client.css`, `client.root`, i18n и Vite-плагины (например, Tailwind не подключался). Теперь — `TustenError: Config at … must export a default object`.
- **Source maps теперь попадают в npm-пакет.** `dist/**/*.map` исключались из `files`, хотя сборка (`tsup` с `sourcemap: true`) оставляет в JS комментарии `//# sourceMappingURL=…`. Vite у потребителя пытался прочитать отсутствующий файл и писал при каждом старте `Failed to load source map … ENOENT`. Карты self-contained (`sourcesContent`), поэтому стеки SSR снова маппятся в исходные `.ts`/`.tsx`.

### Published

- `@tusten/core@0.2.0-beta.7` в npm (`beta` / `latest`).
- `create-tusten-app@0.2.0-beta.7` в npm (`latest` / `beta`) — первый релиз скаффолдера.

## [0.2.0-beta.6] — 2026-11-18

### Breaking

- **Дефолтное имя cookie с выбранным языком — `lang`** (было `tusten_locale`). Старые cookie больше не читаются: пользователь один раз получит язык из `Accept-Language` / `defaultLocale`. Вернуть прежнее имя — `defineConfig({ i18n: { key: 'tusten_locale', defaultLocale, locales } })`.
- **`client.layouts` и `route.type` удалены.** Layout теперь задаётся в `defineRoute` через `route.layout`: `'Page/Layout:Main'`, массив для вложенности или `false`/`[]` для отказа. Если в конфиге есть `client.layouts`, загрузчик выведет warning и проигнорирует его. Если в маршруте остался `type`, `buildRouteTree` тоже выведет warning.
- **`client.rootElement` удалён** и заменён на `client.root.container`. `client.root` теперь объект `{ component?, container? }`; короткая строка `root: 'Page/Controller:Root'` поддерживается только для `component`.

### Added

- **`slice.state`** — прямое чтение состояния слайса как свойства (`slice.state`). `getState()` оставлен `@deprecated`-алиасом и больше не используется внутри фреймворка, в примерах и документации.
- **Root controller (`client.root.component`)** — компонент-оболочка всего приложения, которая рендерится всегда: SSR, гидрация, SPA-loading, ошибка и 404. Получает `children`, `route`, `router`, `status` (`ready` / `loading` / `error` / `not-found`) и `error`. Внутри доступны `useSlice`/`useRouter`/`useRoute`, а React-контекст корня видят все layouts и страницы. Не задан — поведение как раньше, без обёртки.
- **`useRoute()`** — публичный конфиг текущего маршрута в root controller, layouts и страницах. Новый тип `TustenClientRoute` — JSON-safe проекция `TustenRoute`; на сервере и клиенте используется одна функция проекции, поэтому нет hydration mismatch.
- **`route.layout`** — layout как часть маршрута: строка (полная цепочка), массив (явная вложенность root → leaf), `undefined` (наследовать от `parentId`), `false`/`[]` (без layout'ов). Строка/массив заменяют унаследованную цепочку, дубликаты подряд удаляются. Layout всегда опционален.
- **`client.root.container`** — настройка контейнера приложения: `tag` (по умолчанию `div`), `id` (по умолчанию `root`, `false` — без id) и `attributes` (`class`, `data-*`, `aria-*`, `style`, ...). Клиент находит контейнер по служебному `data-tusten-root`, поэтому смена id/тега не ломает гидрацию. Событийные атрибуты (`on*`) запрещены — это статичный HTML.
- **`i18n.key`** — имя cookie с выбранным языком. Действует и на сервере (`resolveRequestLocale`), и на клиенте (`setLocale`); ключ уезжает в `window.__ROOT_I18N__` (`cookieKey`), поэтому SSR и гидрация используют одно и то же имя. Дефолт — `LOCALE_COOKIE` (`lang`). Имя валидируется при загрузке конфига (RFC 6265 token, обрезается по краям): пустая строка, пробелы и разделители — `TustenError`.
- **`<html lang>`** — SSR, SPA и 404 отдают атрибут `lang` с locale запроса (нужен скринридерам, SEO, спеллчекеру и CSS `:lang()`). При выключенном i18n атрибут не рендерится.
- `RootErrorBoundary` получил `resetKey`: при SPA-навигации пойманная ошибка больше не «залипает» после перехода на другую страницу.
- Тесты на кастомный ключ cookie: `config`, `negotiate`, `boot`, `locale`, `runtime`, `ssr-head`. Всего 497 тестов (32 файла).
- **Dev-оверлей ошибок в браузере.** Падение SSR отдаёт отдельную страницу с описанием, стеком и code frame вокруг строки; стек маппится по sourcemap через `vite.ssrFixStacktrace` (в кадрах исходные `.tsx`), кадры кликабельны и открывают файл в редакторе (`/__open-in-editor`).
- **Ошибки SSR после отправки shell** (стриминг) уезжают в HTML как `window.__TUSTEN_SSR_ERRORS__`; клиент показывает их оверлеем поверх частичной страницы, потому что статус ответа уже отправлен.
- **Клиентский оверлей** (`@tusten/core/client/dev-overlay`, shadow DOM): описание, стек, копирование, переход в редактор, закрытие по Esc. Ловит гидрацию (`onRecoverableError`), SPA-навигацию, initial prefetch, `window.error` / `unhandledrejection` и ошибки, пойманные `RootErrorBoundary`. Одинаковые ошибки дедуплицируются; при сбое динамического импорта оверлей подсказывает проверить, запущен ли dev-сервер.
- **Prod-страница 500** с коротким `Код ошибки` и без стека/путей; код пишется в лог (`[tusten] <label> [id]: …`) и связывает ответ пользователя с записью.
- Новая точка входа пакета `@tusten/core/client/dev-overlay` (tsup entry + `exports`); в prod-бандл не попадает — entry импортирует её динамически внутри `if (import.meta.env.DEV)`.
- **`useNavigation()`** — единый хук навигации: `pathname`, `params`, `query`, `route` и методы `push` / `replace` / `back` / `prefetch` / `reload`. Заменяет связку `useRouter()` + `usePathname()` + `useParams()` + `useQuery()`.
- **`router.reload(options?)`** — перезапуск лоадеров текущего маршрута без смены URL и history. По умолчанию обновляет глобальные и page-слайсы, сбрасывает клиентский кэш `Service` и сохраняет локальный state компонентов. Опции: `global` (по умолчанию `true`), `cache` (`false` — сбросить кэш), `remount` (перемонтировать страницу), `middleware` (прогнать клиентскую цепочку). Ошибка не заменяет страницу на `components.error`; при гонке с навигацией побеждает последняя операция. До инициализации client-entry — полная перезагрузка.
- **`SliceRegistry.adoptGlobal(source)`** — атомарная подмена global-слайсов (используется `router.reload`, чтобы при ошибке не оставить частично обновлённые глобальные состояния).

### Deprecated

- `useRouter()`, `usePathname()`, `useParams()`, `useQuery()` — используйте `useNavigation()`. Старые хуки остаются тонкими обёртками.

### Fixed

- **После `router.reload()` переставали обновляться слайсы.** `adoptPage` / `adoptGlobal` заменяют инстансы без `notifyKey`, а `useSlice` оставался подписан на уничтоженный слайс: `setState` нового инстанса не вызывал re-render. Теперь `subscribe` для `useSyncExternalStore` зависит от текущего инстанса и переподписывается после подмены.
- **SSR игнорировал cookie с locale.** В `readLocaleCookie` условие `pair.slice(0, idx).trim() !== key || LOCALE_COOKIE` было всегда истинным, поэтому выбор пользователя (`setLocale`) не учитывался — locale всегда бралась из `Accept-Language` / `defaultLocale`.
- **SPA-навигация при ошибке больше не молчит.** Если `clientPrefetch` или загрузка чанка маршрута падают, рендерится `components.error` (в dev плюс оверлей), а не остаётся старая страница без объяснения.
- **Back в SPA терял query-параметры.** Обработчик `popstate` передавал только `window.location.pathname`, поэтому back с `/about?tab=router` вёл на `/about`, а `replaceState` затирал предыдущие записи истории. Теперь учитывается `pathname + search`, и back возвращает на предыдущую вкладку/страницу.
- **Фатальный сбой клиента в SPA** (без SSR) показывает текст «Не удалось загрузить страницу. Обновите её» вместо пустого экрана; SSR-разметка при этом не затирается.
- В dev- и prod-ответах 500 используется один и тот же путь `fail()`: раньше dev отдавал `<pre>` с одним `message`, без стека и без code frame.

### Changed

- Пути в `client.*` задаются относительно `clientDir` без `./`: `Page/Controller:Root`, `layouts/Main`. Старый вид с `./` поддерживается — нормализуется при загрузке конфига.
- `window.__ROOT_I18N__` содержит `cookieKey`; `I18nBootstrap.cookieKey` применяется в `initI18n` через `setLocaleCookieKey`.
- CHANGELOG переехал в `packages/tusten/CHANGELOG.md` и отслеживается git; `prepack` больше не копирует его из корня.
- README: цепочка определения locale и пример конфига описывают `i18n.key` и дефолт `lang`.

## [0.2.0-beta.5] — 2026-11-14

### Breaking

- **Формат `tusten.config.ts`** приведён к структуре `ResolvedTustenConfig`:
    ```ts
    export default defineConfig({
        ssr: true,
        client: {
            clientDir: 'client',
            layouts: { main: './layouts/Main.tsx' },
            css: ['styles/main.css'],
            components: { error, loading, notFound },
        },
        server: { serverDir: 'server', port, host, routes, plugins, rpc },
        middleware,
        vite,
        build,
        runtimeConfig,
        fastify,
    })
    ```
    - `clientDir`, `layouts`, `css`, `components` переехали в `client`;
    - `serverDir` и `rpc` переехали в `server`;
    - `css` теперь **массив** путей (было `{ main: string }`) — в dev каждый файл даёт свой `<link>`.
- **`Slice.dispose()` → `Slice.destroy()`**. `dispose()` оставлен как `@deprecated`-алиас, но теперь тоже очищает state. Уничтоженный слайс: `setState` — no-op (+ `console.warn` вне production), `subscribe` — пустая отписка.
- **`SerializedState.slices[*].config`** — новый элемент `__ROOT_STATE_STR__` (в типе `optional` для чтения старых снимков).

### Added

- `AbstractSlice.destroy()` / `isDestroyed()`; уничтожение освобождает подписчиков и state.
- `_initState(result, config)` / `hydrate(result, config)`: вторым аргументом приходит `dataFactoryArguments` фабрики. Config сериализуется в `__ROOT_STATE_STR__`, поэтому SSR-гидратация на клиенте получает те же значения, что и сервер.
- `SliceRegistry.adoptPage(source)` — атомарная подмена page-слайсов при SPA-навигации; `setPage` / `setGlobal` уничтожают заменяемый инстанс.
- `setState` для plain-объектов делает **поверхностный мерж** (было — полная замена): `setState({ total: 0 })` сохраняет остальные ключи. Для массивов, `Map`/`Date` и экземпляров классов — замена. Новый публичный тип `SlicePatch<TState>`.
- SSR: заголовки `Cache-Control: no-store` и `Vary: Accept` (404), кэш `loadModule` в prod, статические фрагменты документа вынесены из per-request пути.
- `utils/fs`: `resolveRealPath()` и `toVitePath()` — канонический регистр путей для Vite/HMR.
- `getRouter()` — навигатор без React-контекста для обработчиков, сервисов и таймеров. Тот же API, что у `useRouter()`.
- **i18n клиентских модулей.** Импорт `import rk from 'i18n!<Module>'` (единственный синтаксис). Словари — `client/<Module>/lang/<locale>/<locale>.json`; конфиг — `defineConfig({ i18n: { defaultLocale, locales } })`.
    - `rk(key, ctx?)` — ключ = текст на исходном языке, поиск `ctx@@key` → `key`; нет перевода → ключ, без ошибок. Битый JSON и нестроковые значения — ошибка сборки.
    - `template(str, params, locale?)` — `{name}` и `{n, plural, one {…} few {…} many {…} other {…}}` (подмножество ICU, `other` обязателен).
    - Locale: cookie `tusten_locale` → `Accept-Language` (с `q`) → `defaultLocale`. SSR-рендер и словари встраиваются в HTML; гидрация без mismatch. Параллельные запросы изолированы через `AsyncLocalStorage`.
    - `setLocale(l)` (`@tusten/core/client`) — cookie и перезагрузка страницы. Реактивного переключения нет.
    - Типы: `declare module 'i18n!*'` подключается через `@tusten/core/client`.
    - Тесты: `i18nTestPlugin()` из `@tusten/core/server` — в Vitest `i18n!X` превращается в заглушку, `rk(key)` возвращает `key`.
    - `tusten inspect` печатает i18n-модули: число ключей по locale, отсутствующие словари, ошибки JSON.

### Fixed

- **HMR на Windows/macOS**: правка компонента не подхватывалась без перезапуска dev, если регистр в спеке не совпадал с файлом (`'HomePage/view'` ↔ `View.tsx`). Причина — Vite регистрировал модуль под `view.tsx`, а watcher присылал `View.tsx`. Пути канонизируются через `realpathSync.native` в `module-loader`, `vite/plugin` и `serialize`.
- `serialize`: `modulePath` ломался, когда `projectDir` был коротким путём (`C:\Users\AV-BAR~1\...`), а `realpath` — длинным (`../../../../../...`).
- SSR: исключение после `reply.hijack()` (парсинг URL, 404-рендер, middleware) оставляло запрос висеть до таймаута — добавлен внешний `try/catch` и guard на повторный `end()`. В production клиенту больше не уходит текст внутренней ошибки.
- `queryToObject` падал с `URIError` на битом percent-encoding (`?a=%`) — заменён на `URLSearchParams`.
- SPA-переход: при ошибке `loadData` новая страница больше не оставляет пользователя с уже уничтоженными слайсами — prefetch идёт в отдельный реестр, подмена только после успеха.
- независимые фабрики грузятся параллельно, и для `runPagePrefetch`, и для `runGlobalPrefetch`. Каждая ждёт только свои зависимости. Порядок записи в `slices` и `registry` остался прежним (топологический)
- чанки шаблона и `layout`, `Error` и классы слайсов грузятся параллельно. `Loading` в `SSR` больше не качается. Добавил защиту от устаревшей навигации, `onRecoverableError` для `hydration` `mismatch` и прогрев чанка шаблона при prefetch. resolveMeta больше не блокирует `SPA-переход`, и `document.title` перестал затираться (раньше `route.title` перетирал заголовок из `meta`).
- `CSS` берётся по всей цепочке `layout` и из imports. В `<head>` добавлен `modulepreload` для `client.js`, чанков маршрута и слайсов. Слои и шаблон грузятся параллельно, `ErrorComponent` стартует до `prefetch`.

### Changed

- `../../examples/basic` переведён на новую структуру конфига; `UserListState.limit` демонстрирует второй аргумент `_initState`.
- Документация: `README.md` — генерируемая копия корневого (`prepack`), правило зафиксировано в `AGENTS.md`; файл добавлен в `.gitignore`.
- `useRouter()` — тонкая обёртка над `getRouter()`. Вызов вне `<RootProvider>` больше не бросает `TustenError`.

## [0.2.0-beta.4] — 2026-11-12

### Added

- `resolveMeta`: динамический `<title>` из `readMethod` / `getMetaCallback` (`MetaResult.title`); приоритет — метод > `metaConfig.title` > `'Страница'`.
- `Service`: LRU-кэш (`cacheMaxEntries`, по умолчанию 500) и `cacheSize()` для тестов.

### Changed

- `Service` и `RpcError` экспортируются как есть, без префикса `Tusten`.

### Published

- `@tusten/core@0.2.0-beta.4` в npm (`beta` / `latest`).

## [0.2.0-beta.1] — 2026-11-11

### Added

- Публикация под именем **`@tusten/core`** (ранее пакет назывался `setti`).
- Три entry points: `@tusten/core` (client-safe), `@tusten/core/server` (Node), `@tusten/core/client` (React).
- SSR / SPA / prod build: `renderToPipeableStream` + `hydrateRoot`, per-route `ssr: false`, `?noSSR=true`, стриминг, CSS (Tailwind и per-component).
- Файловый роутинг `defineRoute`: `index`, `parentId`, `path` / `slug` (динамические сегменты), вложенные layouts, error boundary / loading / notFound.
- JSON-RPC 2.0: `defineObject`, `/service`, batch, Standard Schema (valibot / zod / arktype), `auth`, `ctx.call`, `System.Describe`, ALS executor для SSR.
- `defineServerRoutes` / `defineServerPlugins`, три реестра middleware.
- Слайсы: `AbstractSlice` / `Slice` / `SliceRegistry` (page + global), `useSlice` / `useStrictSlice` / `useSliceRef`, изоморфный `loadData`.
- SEO / meta: `metaConfig`, `readMethod`, `getMetaCallback`, `usePageMeta`, `microdata` (JSON-LD).
- `devalue` в `__ROOT_STATE_STR__` (`Map`, `Set`, `Date`, `BigInt`, `undefined`, `NaN`, циклы).
- Cross-page кэш `Service`: TTL, `invalidate()`, `<Link prefetch>`.
- Unit-тесты (Vitest), CI GitHub Actions (`format:check`, `lint`, `typecheck`, `test`), Prettier + ESLint.

### Added

- Первый коммит: структура монорепо (`..` + `examples/basic`), скаффолд клиента и сервера, базовая документация.

[Unreleased]: https://github.com/yartema/tusten-framework/compare/v0.2.0-beta.8...HEAD
[0.2.0-beta.8]: https://github.com/yartema/tusten-framework/compare/v0.2.0-beta.7...v0.2.0-beta.8
[0.2.0-beta.7]: https://github.com/yartema/tusten-framework/compare/v0.2.0-beta.6...v0.2.0-beta.7
[0.2.0-beta.6]: https://github.com/yartema/tusten-framework/compare/v0.2.0-beta.5...v0.2.0-beta.6
[0.2.0-beta.5]: https://github.com/yartema/tusten-framework/compare/v0.2.0-beta.4...v0.2.0-beta.5
[0.2.0-beta.4]: https://github.com/yartema/tusten-framework/compare/v0.2.0-beta.1...v0.2.0-beta.4
[0.2.0-beta.1]: https://github.com/yartema/tusten-framework/compare/v0.2.0-alpha.3...v0.2.0-beta.1
[0.2.0-alpha.3]: https://github.com/yartema/tusten-framework/compare/b07c3ae...v0.2.0-alpha.3
[0.1.0]: https://github.com/yartema/tusten-framework/commit/b07c3ae
