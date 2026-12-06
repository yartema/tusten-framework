# Data-слой в tusten — `Record`, `RecordSet`, `DataSet`, `Query`, `Memory`, `Service`

Data-слой — это изоморфный набор классов для работы с данными в `loadData`,
слайсах и JSON-RPC. Один и тот же код выполняется на сервере и в браузере:

- `Record` — live-запись поверх компактного JSON (**wire**);
- `RecordSet` — live-коллекция записей;
- `DataSet` — транспортный контейнер ответа источника;
- `Query` — фильтр, сортировка и пагинация;
- `Memory` — локальный источник данных без сервера;
- `Service` — JSON-RPC-источник с тем же контрактом, что и `Memory`.

> Фабрики и `loadData` — [`Factories.md`](Factories.md). Слайсы и гидратация —
> [`Slices.md`](Slices.md).

## Содержание

- [Быстрый старт](#быстрый-старт)
- [Wire и live](#wire-и-live)
- [`Record`](#record)
- [`Field` и типы полей](#field-и-типы-полей)
- [`RecordSet`](#recordset)
- [`DataSet`](#dataset)
- [`Query`](#query)
- [`Memory`](#memory)
- [`Service`](#service)
- [State и слайсы](#state-и-слайсы)
- [JSON-RPC: wire в обе стороны](#json-rpc-wire-в-обе-стороны)
- [Функции в state](#функции-в-state)
- [Бренды и guards](#бренды-и-guards)
- [Ограничения](#ограничения)
- [Чек-лист](#чек-лист)

## Быстрый старт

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

const users = new Service<UserData>({
    endpoint: 'Users',
    record: User,
    keyProperty: 'id',
    binding: { query: 'List' },
    cache: 30_000,
})

export class UserListSlice extends ListSlice<UserData> {}

export const UserListLoader: FactoryImplementation<RecordSet<UserData>> = {
    async loadData(args) {
        return users.query(new Query().limit(Number(args.limit ?? 10)))
    },
    slice: UserListSlice,
}
```

```tsx
// client/HomePage/view.tsx
import { useRecordSet } from '@tusten/core/client'
import type { UserData } from 'User/Record/User'

export function View() {
    const list = useRecordSet<UserData>('UserList')
    if (!list) return <div>Загрузка…</div>

    return (
        <ul>
            {list.getItems().map((user) => (
                <li key={user.id}>{user.name}</li>
            ))}
        </ul>
    )
}
```

`ListSlice` уже умеет достать `RecordSet` из `DataSet`, plain-массива и
`{ items }`. `useRecordSet` подписан на мутации коллекции и вложенных записей.

`Record` конфликтует с глобальным TypeScript `Record<K, V>`. В прикладном коде
используйте локальный алиас:

```ts
import { Record as EntityRecord } from '@tusten/core'
```

Пакет экспортирует именно `Record`: «`EntityRecord`» — это алиас импорта, а не
отдельный класс.

## Wire и live

**Wire** — каноническое JSON-представление записи или коллекции. Оно едет в
`__ROOT_STATE_STR__`, JSON-RPC и кэш `Service`.

```json
{
    "_type": "record",
    "_entity": "User",
    "d": [1, "John"],
    "s": [
        { "n": "id", "t": "Число целое" },
        { "n": "name", "t": "Строка" }
    ],
    "f": 0,
    "n": false,
    "del": false
}
```

- `d[i]` ↔ `s[i].n` — значения и схема полей;
- `f: 1` — есть несохранённые изменения;
- `n: true` — запись ещё не сохранялась;
- `del: true` — запись помечена удалённой;
- `i` — instance-state (только для `Record._properties`);
- `_entity` — `entityName` класса, чтобы восстановить его через `defineRecord`.

**Live** — объект `Record`/`RecordSet`, с которым работает код. Live-объект
хранит wire внутри по ссылке:

```ts
record.toJSON() // wire за O(1), без копирования
record.getRawData() // plain-объект, собранный через Field
```

Для `RecordSet` wire выглядит так:

```json
{
    "_type": "recordset",
    "_record": "User",
    "d": [
        [1, "John"],
        [2, "Jane"]
    ],
    "s": [
        { "n": "id", "t": "Число целое" },
        { "n": "name", "t": "Строка" }
    ],
    "meta": { "total": 2, "more": false }
}
```

## `Record`

### Создание

```ts
import { Record } from '@tusten/core'

const record = new Record({
    rawData: { id: 1, name: 'John' }, // auto-schema
    keyProperty: 'id',
    isNew: true,
})

const same = Record.fromObject({ id: 1, name: 'John' }) // короче: объект → Record
const user = User.fromObject({ id: 1, name: 'John' }) // подкласс → _entity: 'User'

const fromWire = Record.fromWire(userWire) // klass из `_entity`, если зарегистрирован
const empty = new Record({ fields: [idField, nameField] })
```

Опции: `wire`, `rawData`, `fields`, `keyProperty`, `isNew`, `isDeleted`,
`readonly`.

### Чтение и запись

```ts
record.get('name') // 'John'
record.set('name', 'Jane')
record.set({ name: 'Jane', id: 1 })
record.has('name') // true
```

- `set` пишет **in-place** в wire, помечает поле изменённым и уведомляет
  подписчиков.
- Новое поле добавляется в wire-схему автоматически (`createFieldForValue`).
- Поле из `readonly` (или `Field.isReadonly()`) не меняется.
- `get` сначала смотрит изменённое wire-поле, потом computed-свойство,
  instance-state, default и только затем wire.

### Computed- и instance-свойства

```ts
class User extends Record<UserData> {
    protected readonly _properties = {
        displayName: {
            get(this: User): string {
                return `${this.get('firstName')} ${this.get('lastName')}`
            },
        },
        selected: {
            get(this: User): boolean {
                return false
            },
            set(this: User, value: boolean): void {
                // ничего не вернули → значение останется только в instance-state
            },
        },
    }
}
```

- `get` — вычисляемое или instance-значение;
- `set` — если вернул значение, оно пишется в wire; если `void`, значение
  считается instance-only;
- `def` — значение по умолчанию (значение или чистая функция от `this`).

Instance-state не попадает в `getRawData()`, но сохраняется в wire-поле `i`
(например, выделение строки в таблице) и переживает SSR.

### Изменения и состояние

```ts
record.isNew() // true до первого acceptChanges
record.isChanged() // есть изменения / new / deleted
record.isDeleted()

record.getChanges() // изменённые поля; для новой записи — все поля
record.acceptChanges() // зафиксировать изменения
record.resetChanges() // откатить к последнему acceptChanges
record.delete() // soft-delete: del: true
record.undelete()

record.getState() // 'clean' | 'changed' | 'new' | 'deleted'
```

`getKey()` и `getKeyProperty()` определяют ключ: явная опция → `_keyProperty`
класса → `id` → `Id` → `''`.

### Подписка

`Record` наследует `Base`:

```ts
const unsubscribe = record.subscribe(() => {
    console.log(record.getVersion())
})
```

`subscribe` и `getVersion` — основа хуков `useRecord`/`useRecordSet`.

## `Field` и типы полей

`Field` — схема wire-поля: имя, тип, default, `serialize`/`deserialize`,
`toSchema`, `isReadonly`.

| `FieldType` | Wire-тип по умолчанию | Значение      |
| ----------- | --------------------- | ------------- |
| `string`    | `Строка`              | строка        |
| `integer`   | `Число целое`         | целое число   |
| `real`      | `Число`               | дробное число |
| `boolean`   | `Булево`              | `boolean`     |
| `date`      | `Дата`                | `Date`        |
| `uuid`      | `UUID`                | строка        |
| `object`    | `Объект`              | plain-объект  |
| `array`     | `Массив`              | массив        |

```ts
import { createField, createFieldForValue, inferFieldType } from '@tusten/core'

createField({ n: 'email', t: 'Строка' }) // StringField
createFieldForValue('amount', 42) // IntegerField
inferFieldType(new Date()) // FieldType.date
```

Псевдонимы wire-типов (`float`, `double`, `decimal`, `datetime`, `identity`,
`link`, `enum`, `record`, `model`, `recordset`, ...) нормализуются в один из
восьми типов. Свой тип можно добавить через `registerFieldType` и
`TYPE_CONSTRUCTORS`.

## `RecordSet`

`RecordSet` — live-коллекция. Строки wire (`d`) и общая схема (`s`) общие с
записями, созданными через `at()`: `record.set(...)` меняет строку коллекции и
уведомляет её подписчиков.

```ts
const set = new RecordSet<UserData>({
    record: User,
    rawData: [{ id: 1, name: 'John' }],
    meta: { total: 100 },
})

const same = RecordSet.fromArray<UserData>([{ id: 1, name: 'John' }], { record: User })

set.at(0) // Record<UserData> | undefined
set.getAll() // Record<UserData>[]
set.getRecordById(1) // Record<UserData> | undefined
set.getItems() // plain-массив загруженных записей
set.getCount() // meta.total ?? d.length
set.getMetaData() // { total, more, ... }
set.getKeyProperty()
set.getFields()
```

Итерация:

```ts
set.each((record, index, collection) => {
    console.log(index, record.get('name'))
})

const names = set.map((record) => record.get('name'))
const admins = set.filter((record) => record.get('role') === 'admin')
const sorted = set.sort((a, b) => a.get('id') - b.get('id'))
```

`each` идёт по фактически загруженным строкам, а не по `getCount()`: при
пагинации `meta.total` может быть больше `d.length`.

Мутации:

```ts
set.add({ id: 2, name: 'Jane' })
set.add(new User({ rawData: { id: 3, name: 'Bob' } }), 0)
set.addAll([{ id: 4, name: 'Alice' }])
set.remove(record)
set.removeAll() // = clear()
set.setItems([...])
set.setMetaData({ total: 200 })
```

`add`/`remove`/`setItems` сбрасывают внутренний кэш записей, поэтому `at(i)`
всегда возвращает запись с актуальной ссылкой на строку.

`delete()` помечает удалёнными все записи (данные остаются), `undelete()`
снимает пометки. `acceptChanges()`/`resetChanges()` работают по всем записям.

## `DataSet`

`DataSet` — **транспортный контейнер** ответа источника. Он понимает wire,
`{ items }`, `{ item }`, plain-массив и plain-объект, но в state слайса его
класть нельзя.

```ts
const data = new DataSet({
    rawData: { items: [{ id: 1, name: 'John' }], total: 1 },
})

data.getAll() // RecordSet — никогда не undefined
data.getRow() // Record | undefined
data.getScalar('total') // 1
data.getMetaData() // { total: 1 }
data.getPlain() // нормализованный plain-ответ
data.toJSON() // wire для wire/live, plain — как есть
data.isWire()
```

Если данных нет, `getAll()` возвращает пустой `RecordSet`, а `getRow()` —
`undefined`.

Именно `DataSet` возвращают `Service.query()`/`Memory.query()`, поэтому
`_initState` не зависит от формы ответа сервера:

```ts
protected _initState(result: DataSet): RecordSet<UserData> {
    return result.getAll()
}
```

Готовые `ListSlice`/`ItemSlice` уже делают это за вас.

## `Query`

```ts
import { Query } from '@tusten/core'

const query = new Query()
    .eq('role', 'admin')
    .like('name', 'Jo')
    .orderBy('id', true)
    .select('id, name')
    .limit(20)
    .offset(40)
    .meta({ source: 'table' })
```

Операторы: `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`, `like`.

```ts
query.where({ field: 'role', op: 'eq', value: 'admin' })
query.where({ role: 'admin' }) // объект трактуется как набор eq-условий
query.where((record) => record.get('id') > 10) // только Memory/defineFunction
```

`where` можно вызывать несколько раз — условия объединяются через `AND`.

`select` задаёт дополнительные поля списочного метода. Принимает строку,
массив имён или объект `field → значение`.

```ts
query.toParams() // { filter?, orderBy, limit?, offset, select?, meta }
query.toJSON() // { _type: 'query', ...toParams() }
query.clone()
query.clear()

Query.fromParams(params)
Query.fromWire(query.toJSON())
```

`Service.query(new Query()...)` по умолчанию отправляет в БЛ аргументы
списочного метода (`toListParams()`):

```ts
query.toListParams()
// {
//   Filter: { role: 'admin', age: { gt: 18 } },
//   Sorting: [{ n: 'id', o: true, l: false }],
//   Navigation: { Offset: 40, Limit: 20, HasMore: true },
//   AdditionalFields: ['id', 'name'],
// }
```

- `Filter` — `field → значение`; массив значений означает `OR`, а операторы
  кроме `eq`/`in` уходят как `{ op: value }`;
- `Sorting` — `{ n: selector, o: desc, l: nullPolicy }`;
- `Navigation` — `null`, если `limit`/`offset` не заданы;
- `AdditionalFields` — значения из `select()`.

Форму можно переопределить опцией `queryMapper`. В JSON-RPC сам `Query`
едет как `_type: 'query'`.

Функция-предикат не переносится замыканием: в JSON-RPC её нужно
зарегистрировать через `defineFunction`, иначе сериализация бросит
`TustenError`. В `toListParams()` предикат запрещён — используйте `Memory`
или `queryMapper`.

## `Memory`

Локальный источник без сервера. Реализует тот же `DataSource`, что и
`Service`.

```ts
import { Memory, Query } from '@tusten/core'

const users = new Memory<UserData>({
    data: [
        { id: 1, name: 'John' },
        { id: 2, name: 'Jane' },
    ],
    record: User,
    keyProperty: 'id',
    clone: true, // не менять исходный массив (по умолчанию true)
})

const data = await users.query(new Query().like('name', 'J').limit(10))
data.getAll().getItems()

await users.read(1)
await users.create({ id: 3, name: 'Bob' })
await users.update(record) // пишет изменения и вызывает acceptChanges()
await users.move(3, 1, { position: 'before' })
await users.destroy([1, 2])

users.getData() // live-записи
```

`Memory` можно положить в state слайса: `toJSON()` отдаёт
`{ _type: 'memory', options }`, а `fromWire` восстанавливает данные и класс
записи из реестра.

## `Service`

`Service` — изоморфный JSON-RPC-источник. Публичный CRUD-контракт — как у
`DataSource`/`ICrud`: `query`, `read`, `create`, `update`, `move`, `destroy`.

```ts
const users = new Service<UserData>({
    endpoint: 'Users',
    keyProperty: 'id',
    binding: {
        query: 'List',
        read: 'Read',
        create: 'Create',
        update: 'Update',
        move: 'Move',
        destroy: 'Delete',
    },
    cache: 30_000,
    record: User,
    itemsProperty: 'items',
    metaProperty: 'meta',
    recordProperty: 'item',
    // queryMapper: (query) => query.toParams(), // переопределить форму params
    updateOnlyChanged: false,
})
```

CRUD-методы:

```ts
await users.query(new Query().limit(10)) // DataSet
await users.read(1) // Record
await users.create(data) // Record
await users.update(record) // DataSet | void + acceptChanges
await users.move(3, 1, { position: 'before' }) // void
await users.destroy(1) // void
```

Низкоуровневые вызовы:

```ts
await users.call('List', params) // произвольный метод, результат оживлён
await users.callRaw('List', params) // низкоуровневый Response
```

Поведение:

- `query` по умолчанию отправляет `query.toListParams()` (`Filter`, `Sorting`,
  `Navigation`, `AdditionalFields`); `queryMapper` переопределяет форму.
- `read`/`create` возвращают `getRow(recordProperty)`; если сервер не вернул
  запись — `TustenError`.
- `update` после успешного ответа вызывает `acceptChanges()`. С
  `updateOnlyChanged: true` отправляет `getChanges()`, иначе `getRawData()`.
- `move` по умолчанию отправляет `{ ObjectId, DestinationId, Order?,
HierarchyName?, ObjectName?, IndexNumber?, Sorting? }`; маппер
  `paramsMapper.move` переопределяет форму.
- `call` превращает wire-ответ в live-`Record`/`RecordSet` и оживляет
  `_type`-маркеры (`Query`, `Memory`, `Service`, функции). `callRaw` params
  сериализует, но результат **не** оживляет.
- Кэш хранит raw-ответ и оживляет его на каждом чтении: мутация live-записи не
  протекает в кэш.
- `toJSON()` → `{ _type: 'service', options }` (мапперы — имена
  зарегистрированных функций); `Service.fromWire()` восстанавливает источник.
- Ошибки: `RpcError.is(code)`, а не `instanceof`:

```ts
import { RpcError } from '@tusten/core'

try {
    await users.call('Secret')
} catch (err) {
    if (err instanceof RpcError && err.is(-32001)) {
        // не авторизован
    }
}
```

## State и слайсы

`loadData` может вернуть `DataSet`, live-`Record`/`RecordSet`, `Query`,
`Service`, `Memory`, функции или обычные plain-данные. `_initState` обязан
положить в state **live**-значения:

```ts
export class UserListSlice extends ListSlice<UserData> {}

// или вручную:
export class UserListSlice extends Slice<RecordSet<UserData>> {
    protected override _initState(result: DataSet): RecordSet<UserData> {
        return result.getAll()
    }
}
```

Правила:

- `DataSet` в `_state` — `TustenError` с подсказкой
  `getAll()`/`getRow()`. Это транспорт, а не состояние.
- Сырой wire после `_initState` в `hydrate` — тоже `TustenError`: возвращайте
  live-сущности.
- `slice.getPlain()` отдаёт wire/`_type`-маркеры. Для `Record`/`RecordSet` это
  O(1) (`toJSON`).
- На сервере `hydrate(loadResult, config)` вызывает `_initState`; на клиенте
  `hydrateFromState(plain, config)` **не** вызывает `_initState` повторно.
- `__ROOT_STATE_STR__` имеет `version: 2`. Снимок `version: 1` клиент
  отклоняет с понятной ошибкой.
- Готовые слайсы: `ListSlice<T>` (state — `RecordSet<T>`) и `ItemSlice<T>`
  (state — `Record<T> | null`).

Хуки:

```ts
const record = useRecord<UserData>('user') // Record | undefined
const list = useRecordSet<UserData>('users') // RecordSet | undefined
```

`useRecord`/`useRecordSet` ререндерят на `set`/`delete`/`acceptChanges` и
`add`/`remove`/`setItems` (включая `at(i).set(...)`). `useSlice` на мутации
записи не ререндерит — это by design.

## JSON-RPC: wire в обе стороны

Клиент и сервер используют единый кодек:

```text
клиент  Service.call(params)
        → serializeValue(params) → wire/маркеры
        → JSON.stringify → POST /service

сервер  processOne
        → toPlainValue(params) → schema.validate(plain)
        → reviveValue(params) → handler(params, ctx)
        → serializeValue(result) → JSON

клиент  res.json() → reviveValue(result) → live
```

```ts
// клиент: plain-объекты превращаются в live-сущности, Service.call — в wire
const saved = await users.call('Users.Save', {
    user: User.fromObject({ id: 1, firstName: 'John' }),
    query: new Query().eq('role', 'admin'),
    users: RecordSet.fromArray<UserData>([{ id: 2, firstName: 'Jane' }], { record: User }),
})

// сервер
defineObject({
    name: 'Users',
    methods: {
        async Save({ user, query, users }) {
            user.get('firstName') // live Record
            query.getWhere() // live Query
            users.getCount() // live RecordSet
            return { user, users } // клиент снова получит live-сущности
        },
    },
})
```

- `Record`/`RecordSet`/`Query` едут как wire/`_type`-маркеры в params и result.
- Схема (`zod`/`valibot`/`arktype`) видит **plain-проекцию**
  (`getRawData()`/`getItems()`/`toParams()`), а handler получает live-значение.
- Для обычных plain-params трансформации схемы применяются как раньше.
- `DataSet` в params не передаётся: передавайте `Record`/`RecordSet`.
- Чтобы сервер восстановил кастомный класс, серверный модуль должен
  импортировать его (и вызвать `defineRecord`). Иначе `fromWire` даст базовый
  `Record`.
- Batch применяет кодек к каждому запросу.
- `RpcError` проверяйте по коду: `error.is(-32001)`.

## Функции в state

Функции и замыкания не сериализуются. В state/JSON-RPC можно положить только
**зарегистрированную** функцию:

```ts
import { defineFunction } from '@tusten/core'

export function formatMoney(value: number): string {
    return `${value.toFixed(2)} ₽`
}

defineFunction('User/formatMoney', formatMoney)
```

В state она станет `{ _type: 'function', name: 'User/formatMoney' }` и будет
восстановлена из реестра на клиенте. Незарегистрированная функция при
сериализации бросает `TustenError` с путём.

## Бренды и guards

Не используйте `instanceof`: SSR может разложить класс по чанкам. Проверяйте
бренд:

```ts
import { isRecord, isRecordSet, isDataSet, isQuery, isMemory, isService } from '@tusten/core'

if (isRecord(value)) {
    value.get('name')
}
```

Для сырого wire — статические методы:

```ts
Record.isWire(value)
RecordSet.isWire(value)
Query.isWire(value)
Service.isWire(value)
```

## Ограничения

- JSON-RPC — это JSON: `Map`/`Set` вне `Field` по сети не сохраняются. В state
  через `devalue` они работают.
- `Field` сериализует `Date` в строку/wire-значение, `Object`/`Array` — в JSON.
- Адаптеры (`Sbis`/`Xml`/...) не нужны: wire — уже JSON.
- `DataSet` — только транспорт, не состояние.
- Анонимные функции/замыкания в state и params не поддерживаются.
- `join`/`union`/`groupBy`/hierarchy/cursor-navigation в эту итерацию не
  входят.

## Чек-лист

- [ ] Кастомный `Record` зарегистрирован через `defineRecord`.
- [ ] `_initState` возвращает live `Record`/`RecordSet`, а не `DataSet`/wire.
- [ ] Для списка используется `ListSlice`, для одной записи — `ItemSlice`.
- [ ] Функции в state зарегистрированы через `defineFunction`.
- [ ] JSON-RPC-метод импортирует класс записи, если клиент ждёт кастомный класс.
- [ ] Ошибки RPC проверяются через `RpcError.is(code)`.
