# {{PROJECT_NAME}}

Приложение на [tusten](https://github.com/yartema/tusten-framework) — React 19 + Fastify + Vite с SSR и файловым роутингом.

## Требования

- Node.js 20+
- Один из пакетных менеджеров: pnpm, npm, yarn или bun

## Запуск

```bash
{{INSTALL_COMMAND}}
{{DEV_COMMAND}}
```

Откройте http://127.0.0.1:3000.

## Скрипты

- `dev` — dev-сервер: Fastify + Vite, HMR, dev-оверлей ошибок;
- `build` — сборка клиента и сервера в `dist`;
- `start` — запуск production-сборки;
- `inspect` — дамп маршрутов, RPC, i18n и манифеста;
- `typecheck` — проверка типов без сборки;
{{EXTRA_SCRIPTS}}

## Что внутри

{{TOOLS}}

```
client/
  tsconfig.json       # baseUrl ".", paths: shared/*
  layouts/Main.tsx    # общий layout
  Page/
    Factories/
      Root.ts         # getConfig: карта фабрик страницы
      appInfo.ts      # Slice + Service.call('Info')
    router.ts         # маршрут (defineRoute)
    view.tsx          # компонент страницы
  styles/main.css     # глобальные стили
shared/
  app.ts              # общий тип AppInfo и константа APP_STACK
server/
  tsconfig.json       # baseUrl ".", paths: shared/*
  app/App.meta.ts     # JSON-RPC объект App (метод Info)
tusten.config.ts      # конфигурация приложения
```

- Маршрут объявлен в `client/Page/router.ts`; `index: true` делает его главной страницей (`/`).
- Layout задаётся в маршруте (`layout: 'layouts/Main'`), а не в конфиге.
- **JSON-RPC включён** (`server.rpc`): объект `App` лежит в `server/app/App.meta.ts`, клиент вызывает его через `Service` (`client/Page/Factories/appInfo.ts`). На SSR вызов идёт напрямую в handler без HTTP, в браузере — `POST /service`.
- `client/Page/Factories/Root.ts` — `getConfig` страницы; его фабрики грузятся до рендера и на SSR, и при SPA-переходе, поэтому данные уже есть в HTML при первом заходе.
- **Импорты без префиксов.** Внутри `client/` и `server/` пути считаются от корня своей папки: `Page/Factories/appInfo`, `app/App.meta`, без `../`. Это задают `client/tsconfig.json` и `server/tsconfig.json` (`baseUrl: "."`), а Vite читает ближайший конфиг благодаря `vite.resolve.tsconfigPaths`.
- **`shared/` — общий код.** Здесь могут быть не только типы, но и константы/утилиты (`shared/app.ts`): `import type { AppInfo } from 'shared/app'` или `import { APP_STACK } from 'shared/app'`. Внутри `shared/` используйте относительные импорты: ближайший tsconfig для этих файлов — корневой.
- **Граница client/server.** Клиент не импортирует `server/`, сервер — `client/`. Общие значения — в `shared/`; любые мутации — через JSON-RPC (`Service.call`), не прямым импортом серверного кода.
- Старый вариант с `@/` и `@server/` остаётся для существующих проектов: `paths` в корневом `tsconfig.json` + `vite.resolve.tsconfigPaths`. В новых проектах side-конфиги его не наследуют.
- `public/` — статика рядом с `client/` и `server/`: в dev её отдаёт Vite, при сборке она копируется в `dist/client`. Путь меняется через `publicDir` в `tusten.config.ts` (`false` — отключить).
- HTTP-ответы сжаты по умолчанию (brotli/gzip): `@fastify/compress` для API/статики и встроенный zlib для SSR. Если сжимает прокси — `server.compress: false`.

{{AGENTS_NOTE}}

## Tailwind CSS

{{TAILWIND_NOTE}}

## Дальше

- `client/<Page>/router.ts` — добавить страницу;
- `server/<Object>.meta.ts` — добавить JSON-RPC метод (`defineObject`, `ctx.call` для композиции);
- `client/<Page>/Factories/*` и `prefetchConfig` — загрузить данные и слайсы;
- `i18n` в `tusten.config.ts` — словари `client/<Module>/lang/<locale>/<locale>.json`.

Документация фреймворка: [README](https://github.com/yartema/tusten-framework#readme).
