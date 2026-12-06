# Wire-формат JSON-RPC

Готовые пары «запрос → ответ» для `POST /service` (JSON-RPC 2.0). Запросы —
обычный JSON, который отправляет клиент; ответы — то, что сервер реально
возвращает после сериализации live-сущностей.

```bash
pnpm dev:basic
```

```bash
curl -sS http://127.0.0.1:3000/service \
    -H 'content-type: application/json' \
    --data-binary @examples/basic/wire/users-list.request.json
```

PowerShell:

```powershell
$body = Get-Content examples/basic/wire/users-list.request.json -Raw
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3000/service `
    -ContentType 'application/json' -Body $body | ConvertTo-Json -Depth 20
```

## Файлы

| Файл                       | Что показывает                                             |
| -------------------------- | ---------------------------------------------------------- |
| `users-list.request.json`  | обычные plain-параметры списочного метода                  |
| `users-list.response.json` | `Users.List` вернул `RecordSet` → wire в ответе            |
| `users-read.request.json`  | обычный plain-параметр `{ id }`                            |
| `users-read.response.json` | `Users.Read` вернул `Record` → wire в ответе               |
| `users-save.request.json`  | клиент отправил `Record` и `RecordSet` → wire в `params`   |
| `users-save.response.json` | сервер получил live-сущности и вернул их → wire в `result` |

Handlers в `examples/basic/server/users/Users.meta.ts` получают из источника
обычный JSON (`makeUser`), а возвращают `RecordSet` / `Record`. Клиенту ничего
сериализовать не нужно: wire строит сам фреймворк.

```ts
const users = Array.from({ length: limit }, (_, i) => makeUser(offset + i + 1))

return RecordSet.fromArray<User>(users)
return Record.fromObject<User>(makeUser(id))
```

## Отправка с клиента

`Record.fromObject` и `RecordSet.fromArray` принимают обычные объекты/массивы
и сразу строят live-сущности. `Service.call` сериализует их в wire:

```ts
import { RecordSet, Service } from '@tusten/core'
import { User } from 'User/Record/User'

const usersService = new Service<UserData>({ endpoint: 'Users', record: User })

const result = await usersService.call('Save', {
    user: User.fromObject({ id: 9001, name: 'record-from-object' }),
    users: RecordSet.fromArray<UserData>(
        [
            { id: 9002, name: 'set-user-1' },
            { id: 9003, name: 'set-user-2' },
        ],
        { record: User },
    ),
})

result.user.get('name') // live Record
result.users.getCount() // live RecordSet
```

На сервере `Users.Save` получает уже live-`Record`/`RecordSet` — кодек
восстанавливает их из `_type`-маркеров до вызова handler'а.

## Маркеры

Wire — JSON-safe представление live-сущностей. Оно едет и в `__ROOT_STATE_STR__`,
и в JSON-RPC.

- `Record` → `{ "_type": "record", "_entity"?: "User", "d": [...], "s": [...],
"f"?: 0 | 1, "n"?: boolean, "del"?: boolean, "i"?: {...} }`.
  `d[i]` соответствует `s[i].n`.
- `RecordSet` → `{ "_type": "recordset", "_record"?: "User", "d": [[...], ...],
"s": [...], "meta"?: {...}, "i"?: {...} }`.
- `Query` → `{ "_type": "query", "filter"?, "orderBy", "limit"?, "offset",
"select"?, "meta" }`.
- Функция → `{ "_type": "function", "name": "<defineFunction>" }`.

Правила:

- `DataSet` в `params`/`state` не передаётся — только `Record`/`RecordSet`
  (`getAll()`/`getRow()`).
- В схемы (`zod`/`valibot`/`arktype`) приходит plain-проекция
  (`getRawData()`/`getItems()`/`toParams()`), а handler получает live-значение.
- `_entity`/`_record` появляются, если запись/коллекция создана с классом
  (`record: User`). В примере сервер возвращает базовые `Record`/`RecordSet`,
  а клиентский `Service` подставляет класс через опцию `record: User`.
- `id` — произвольный; сервер возвращает его же. Пакет запросов (batch) — тот
  же формат, но JSON-массив, и ответ тоже массив.
