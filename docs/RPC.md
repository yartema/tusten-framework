# RPC: объекты и методы

Tusten описывает объекты бизнес-логики и их JSON-RPC-методы в
`server/**/*.meta.ts` через `defineObject`. Один объект — один файл.

Формат используется одновременно для:

- прикладного `System.Describe` и `ctx.describe()`;
- страницы `/rpc`;
- структурной валидации параметров;
- типизации `handler` и хуков;
- расширения приложением через `meta` и module augmentation.

Это не zod/valibot: нет `transform`, `refine`, async-валидации и сложных
discriminated union. Сложные бизнес-проверки остаются в `handler`.

## Объект

```ts
import { defineObject } from '@tusten/core/server'

export default defineObject({
    name: 'User',
    aliasName: 'UserAlias',
    comment: 'Пользователь системы',
    meta: { responsible: 'Иван Петров' },

    methods: [
        {
            name: 'User.Read',
            aliasName: 'User.Get',
            comment: 'Читает пользователя по идентификатору',
            params: [{ name: 'id', type: { kind: 'uuid' } }],
            result: { type: { kind: 'record', entity: 'User' } },
            handler: async ({ id }) => ctx.db.users.read(id),
        },
    ],
})
```

| Поле        | Обязательно | Назначение                       |
| ----------- | ----------- | -------------------------------- |
| `name`      | да          | Уникальное имя объекта           |
| `aliasName` | нет         | Альтернативное имя               |
| `comment`   | нет         | Описание для UI                  |
| `methods`   | нет         | Массив методов                   |
| `types`     | нет         | Именованные типы для `ref`       |
| `meta`      | нет         | Расширяемые JSON-safe метаданные |

Имена объектов и сегменты методов — `[A-Za-z][A-Za-z0-9_]*`, без точек.
Полное имя метода: `Object.Method`. Если задан `aliasName` объекта, методы
доступны и через него: `User.Read` ↔ `UserAlias.Read`.

## Метод

| Поле        | Обязательно | Назначение                                           |
| ----------- | ----------- | ---------------------------------------------------- |
| `name`      | да          | Полное имя (`User.Read`), начинается с имени объекта |
| `aliasName` | нет         | Альтернативное полное имя (`User.Get`)               |
| `isService` | нет         | Служебный метод: только через `ctx.call`             |
| `comment`   | нет         | Описание для UI                                      |
| `params`    | нет         | Массив `RpcParameterDoc` (или Standard Schema)       |
| `result`    | нет         | Описание результата                                  |
| `handler`   | да          | Обработчик                                           |
| `before`    | нет         | Хук(и) перед `handler`                               |
| `after`     | нет         | Хук(и) после `handler` (в обратном порядке)          |
| `meta`      | нет         | Расширяемые JSON-safe метаданные                     |

### `isService`

`isService: true` — метод недоступен снаружи через `POST /service`
(вернёт `-32601 Method not found`), но доступен из `ctx.call`. В
`ctx.describe()` он остаётся, чтобы разработчики видели метод.

### Параметры

```ts
params: [
    { name: 'FrameId', comment: 'Идентификатор виджета', type: { kind: 'uuid' } },
    {
        name: 'Params',
        comment: 'Параметры вызова',
        required: false,
        type: {
            kind: 'object',
            fields: [
                { name: 'lite', comment: 'Лёгкое чтение', required: false, type: { kind: 'boolean' } },
                { name: 'style_id', required: false, type: { kind: 'integer', size: 64 } },
            ],
        },
    },
]
```

`required` по умолчанию `true`. `default` применяется, если параметр не
передан. У объекта можно задать политику неизвестных полей:
`additional: 'strip' | 'reject' | 'allow'` (по умолчанию `strip`).

### Результат

```ts
result: {
    comment: 'Пользователь',
    type: {
        kind: 'record',
        entity: 'User',
        fields: [
            { name: 'Id', type: { kind: 'uuid' } },
            { name: 'CanEdit', type: { kind: 'boolean' } },
        ],
    },
}
```

## Типы

```ts
type RpcTypeDoc =
    | { kind: 'string' }
    | { kind: 'integer'; size?: 32 | 64; min?: number; max?: number }
    | { kind: 'number'; min?: number; max?: number }
    | { kind: 'boolean' }
    | { kind: 'uuid' }
    | { kind: 'date' }
    | { kind: 'datetime' }
    | { kind: 'time' }
    | { kind: 'null' }
    | { kind: 'json' }
    | { kind: 'unknown' }
    | { kind: 'literal'; value: string | number | boolean | null }
    | { kind: 'enum'; values: Array<string | number> }
    | { kind: 'object'; fields: RpcFieldDoc[]; additional?: 'strip' | 'reject' | 'allow' }
    | { kind: 'array'; items: RpcTypeDoc }
    | { kind: 'record'; entity?: string; fields?: RpcFieldDoc[] }
    | { kind: 'recordset'; entity?: string; fields?: RpcFieldDoc[]; meta?: RpcFieldDoc[] }
    | { kind: 'query' }
    | { kind: 'ref'; name: string }
    | { kind: 'union'; variants: RpcTypeDoc[] }
    | RpcTypeExtensions[keyof RpcTypeExtensions]
```

`record`, `recordset` и `query` на входе принимают live-значение, wire и
plain. В `handler` попадает live-объект (`Record`, `RecordSet`, `Query`).

Именованные типы:

```ts
export default defineObject({
    name: 'Users',
    types: {
        User: { kind: 'object', fields: [{ name: 'id', type: { kind: 'uuid' } }] },
    },
    methods: [{ name: 'Users.Read', result: { type: { kind: 'ref', name: 'User' } }, handler: async () => null }],
})
```

## Валидация

Формат проверяет структуру:

- обязательные/необязательные параметры и поля;
- примитивы, массивы, объекты, `union`/`literal`/`enum`;
- `record`/`recordset`/`query` (live, wire, plain);
- `ref` по именованным типам;
- неизвестные поля — `strip`/`reject`/`allow`.

Ошибка параметров — JSON-RPC `-32602`, `error.data`:

```json
[
    {
        "path": "Params.style_id",
        "code": "invalid_type",
        "expected": "INT64",
        "received": "string",
        "message": "Ожидалось целое число"
    }
]
```

В dev результат тоже проверяется по описанию. Расхождение не ломает ответ —
в консоль пишется `[tusten] RPC contract mismatch`.

## Хуки

```ts
{
    name: 'User.Save',
    before: async ({ params, ctx, state }) => {
        state.startedAt = Date.now()
        if (!ctx.user) throw new Error('Unauthorized')
        params.updatedBy = ctx.user.id
    },
    after: async ({ result, error, state, durationMs }) => {
        if (error) return
        await audit({ durationMs, recordId: result?.getKey() })
    },
    handler: async (params, ctx) => ctx.db.users.save(params),
}
```

Порядок:

1. auth;
2. валидация и revive параметров;
3. `before` в порядке объявления;
4. `handler`;
5. `after` в обратном порядке;
6. валидация/сериализация результата.

`after` выполняется как `finally` — и после успеха, и после ошибки. Ошибка
`before`/`handler` имеет приоритет над ошибкой `after`. `after` может
изменить `hook.result`, изменённый результат уйдёт в ответ. Хуки работают
одинаково для `/service`, `ctx.call`, batch и service-методов; при ошибке
auth или валидации не вызываются.

## `ctx.describe()`

```ts
Describe: {
    comment: 'Описание RPC-объектов и методов',
    result: { type: { kind: 'json' } },
    handler: async (_params, ctx) => ctx.describe(),
}
```

Снимок реестра содержит объекты и методы с `name`, `aliasName`,
`isService`, `comment`, `params`, `result`, `hooks`, `meta`. `handler` и
функции хуков не сериализуются.

## Расширение приложения

`meta` — единственная точка, которая попадает в `ctx.describe()` без
регистрации. Дополняйте интерфейсы через module augmentation:

```ts
// server/rpc-extensions.d.ts
import '@tusten/core/server'

declare module '@tusten/core/server' {
    interface RpcObjectMeta {
        responsible?: string
    }

    interface RpcMethodMeta {
        accessMode?: 0 | 1 | 2
        cache?: { enabled: boolean; lifetimeMs?: number }
    }

    interface RpcTypeExtensions {
        money: { kind: 'money'; currency: string; precision?: number }
    }
}
```

Прикладной тип нужно зарегистрировать в runtime:

```ts
import { registerRpcType } from '@tusten/core/server'

registerRpcType({
    kind: 'money',
    validate(value) {
        if (typeof value === 'object' && value !== null && 'amount' in value) return
        return [
            {
                path: '$',
                code: 'invalid_type',
                expected: 'MONEY',
                received: typeof value,
                message: 'Ожидались деньги',
            },
        ]
    },
})
```

`registerRpcType` вызывайте в модуле, который импортируется из
`tusten.config.ts` (side-effect import) — тогда тип зарегистрирован до
сканирования `*.meta.ts`. Незарегистрированный прикладной `kind` —
`TustenError` при загрузке `*.meta.ts` (scanner) и при старте сервера
(registry). `meta` обязан быть JSON-safe: без функций, классов, `Map`/`Set`,
`undefined` и циклов.

## Совместимость

Старый формат продолжает работать:

- `description` читается как `comment`;
- `internal` читается как `isService`;
- `methods: Record<string, ...>` считается массивом методов с полными
  именами `${object.name}.${key}`;
- `params` можно оставить Standard Schema (valibot/zod/arktype).

Смешивать docs-массив и Standard Schema в одном методе нельзя.

## Страница `/rpc`

Демо-страница `examples/basic/client/RpcPage` строит список из
`ctx.describe()`: объекты, методы, бейджи `service`/`hooks`, alias,
комментарии, таблицу параметров, дерево результата, generic-секцию `meta`,
поиск и фильтр service-методов.
