/** Ошибка валидации Standard Schema. */
export interface StandardSchemaV1Issue {
    readonly message: string
    readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>
}

/** Успешный результат валидации. */
export interface StandardSchemaV1Success<Output> {
    readonly value: Output
    readonly issues?: undefined
}

/** Неуспешный результат валидации. */
export interface StandardSchemaV1Failure {
    readonly issues: ReadonlyArray<StandardSchemaV1Issue>
}

/** Результат валидации. */
export type StandardSchemaV1Result<Output> = StandardSchemaV1Success<Output> | StandardSchemaV1Failure

/**
 * Standard Schema интерфейс (valibot, zod, arktype, effect-schema).
 *
 * Tusten не зависит от конкретной библиотеки валидации — принимает любую,
 * реализующую `~standard`. Стандарт: https://standardschema.dev
 */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
    readonly '~standard': {
        readonly version: 1
        readonly vendor: string
        readonly validate: (value: unknown) => StandardSchemaV1Result<Output> | Promise<StandardSchemaV1Result<Output>>
    }
    /** Фантомные поля для вывода типа (не используются в рантайме). */
    readonly '~tusten-input'?: Input
    readonly '~tusten-output'?: Output
}

/** Схема параметров RPC-метода (Standard Schema). */
export type RpcParamsSchema<P> = StandardSchemaV1<unknown, P>

/** Требование авторизации для метода. */
export type AuthRequirement =
    | false
    | undefined
    | true
    | {
          /** Требуется одна из ролей (массив = OR). */
          roles: string[]
      }

/**
 * Расширяемые метаданные объекта БЛ.
 *
 * Приложение дополняет интерфейс через module augmentation:
 * `declare module '@tusten/core/server' { interface RpcObjectMeta { ... } }`.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RpcObjectMeta {}

/** Расширяемые метаданные метода. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RpcMethodMeta {}

/** Расширяемые метаданные параметра. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RpcParameterMeta {}

/** Расширяемые метаданные поля объекта/записи. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RpcFieldMeta {}

/** Расширяемые метаданные результата. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RpcResultMeta {}

/**
 * Расширяемая карта прикладных типов.
 *
 * Приложение добавляет варианты через module augmentation:
 * ```ts
 * declare module '@tusten/core/server' {
 *     interface RpcTypeExtensions {
 *         money: { kind: 'money'; currency: string }
 *     }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RpcTypeExtensions {}

/** Политика неизвестных полей объекта. По умолчанию `strip`. */
export type RpcUnknownFieldsPolicy = 'strip' | 'reject' | 'allow'

/** Поле объекта (вложенный `object`, `record`, `recordset`). */
export interface RpcFieldDoc {
    /** Имя поля. */
    name: string
    /** Комментарий для UI. */
    comment?: string
    /** Обязательно ли поле. По умолчанию `true`. */
    required?: boolean
    /** Тип значения. */
    type: RpcTypeDoc
    /** Значение по умолчанию. */
    default?: unknown
    /** Пример значения. */
    example?: unknown
    /** Расширяемые метаданные поля. */
    meta?: RpcFieldMeta & Record<string, unknown>
}

/** Описание параметра метода. */
export interface RpcParameterDoc {
    /** Имя параметра. */
    name: string
    /** Комментарий для UI. */
    comment?: string
    /** Обязателен ли параметр. По умолчанию `true`. */
    required?: boolean
    /** Тип значения. */
    type: RpcTypeDoc
    /** Значение по умолчанию. */
    default?: unknown
    /** Пример значения. */
    example?: unknown
    /** Расширяемые метаданные параметра. */
    meta?: RpcParameterMeta & Record<string, unknown>
}

/** Описание результата метода. */
export interface RpcResultDoc {
    /** Комментарий к результату. */
    comment?: string
    /** Тип результата. */
    type: RpcTypeDoc
    /** Расширяемые метаданные результата. */
    meta?: RpcResultMeta & Record<string, unknown>
}

/**
 * Встроенные варианты `RpcTypeDoc`.
 *
 * Прикладные типы добавляются через `RpcTypeExtensions` и
 * `registerRpcType`.
 */
export type RpcKnownTypeDoc =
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
    | { kind: 'object'; fields: RpcFieldDoc[]; additional?: RpcUnknownFieldsPolicy }
    | { kind: 'array'; items: RpcTypeDoc }
    | { kind: 'record'; entity?: string; fields?: RpcFieldDoc[] }
    | { kind: 'recordset'; entity?: string; fields?: RpcFieldDoc[]; meta?: RpcFieldDoc[] }
    | { kind: 'query' }
    | { kind: 'ref'; name: string }
    | { kind: 'union'; variants: RpcTypeDoc[] }

/** JSON-safe описание типа значения. */
export type RpcTypeDoc = RpcKnownTypeDoc | RpcTypeExtensions[keyof RpcTypeExtensions]

/** Ошибка структурной валидации параметров/результата. */
export interface RpcValidationIssue {
    /** Путь от корня params (`Params.style_id`, `items[2].id`). */
    path: string
    /** Машиночитаемый код. */
    code: 'invalid_type' | 'required' | 'unknown_field' | 'invalid_literal' | 'invalid_enum' | 'invalid_format'
    /** Ожидаемый тип. */
    expected: string
    /** Фактический тип. */
    received: string
    /** Человекочитаемое сообщение. */
    message: string
}

/** Контекст валидации прикладного типа. */
export interface RpcTypeValidateContext {
    /** Путь до значения. */
    path: string
    /** Описание типа. */
    type: RpcTypeDoc
}

/**
 * Runtime-обработчик прикладного типа из `RpcTypeExtensions`.
 *
 * `validate` получает уже прошедшее JSON-проверку значение и возвращает
 * issues (пусто/`undefined` — успех). `describe` нормализует описание для
 * `ctx.describe()` (например, раскрывает `ref`).
 */
export interface RpcTypeHandler {
    /** `kind` прикладного типа. */
    kind: string
    /** Проверка значения. Без неё тип ведёт себя как `unknown`. */
    validate?: (value: unknown, ctx: RpcTypeValidateContext) => RpcValidationIssue[] | void
    /** Нормализация описания для `ctx.describe()`. */
    describe?: (type: RpcTypeDoc) => unknown
}

/**
 * Контекст хука RPC-метода.
 *
 * @template P live-параметры.
 * @template R результат handler'а.
 */
export interface RpcHookContext<P = unknown, R = unknown> {
    /** Полное имя метода. */
    method: string
    /** Валидированные live-параметры. */
    params: P
    /** Результат handler'а. Доступен в `after`. */
    result?: R
    /** Ошибка handler'а/предыдущего хука. Доступна в `after`. */
    error?: unknown
    /** Обычный `RpcContext`: requestId, call, user, db, ... */
    ctx: RpcContext
    /** Произвольное состояние между `before` и `after` одного вызова. */
    state: Record<string, unknown>
    /** Время начала вызова (epoch ms). */
    startedAt: number
    /** Длительность вызова. Заполняется в `after`. */
    durationMs?: number
}

/** Хук перед handler'ом. Ничего не возвращает: меняет `hook.params`. */
export type RpcBeforeHook<P = unknown> = (hook: RpcHookContext<P>) => void | Promise<void>

/** Хук после handler'а. Ничего не возвращает: меняет `hook.result`. */
export type RpcAfterHook<P = unknown, R = unknown> = (hook: RpcHookContext<P, R>) => void | Promise<void>

/**
 * Описание одного RPC-метода в `ctx.describe()`.
 *
 * `handler` и хуки в описание не попадают.
 */
export interface RpcMethodDescription {
    /** Полное имя метода (`Users.List`). */
    name: string
    /** Альтернативное полное имя. */
    aliasName: string | null
    /** Служебный метод: недоступен снаружи через `/service`. */
    isService: boolean
    /** Комментарий для админки. */
    comment: string | null
    /** Описание параметров. */
    params: RpcParameterDoc[]
    /** Описание результата. */
    result: RpcResultDoc
    /** Наличие хуков (функции не сериализуются). */
    hooks: { before: boolean; after: boolean }
    /** Расширяемые метаданные. */
    meta: RpcMethodMeta & Record<string, unknown>
    /** @deprecated Используйте `name`. */
    fullName?: string
    /** @deprecated Используйте `comment`. */
    description?: string | null
    /** @deprecated Используйте `params.length > 0`. */
    hasParams?: boolean
    /** @deprecated Используйте `isService`. */
    internal?: boolean
    /** @deprecated Auth остаётся политикой выполнения. */
    auth?: 'public' | 'user' | { roles: string[] }
}

/** Описание объекта бизнес-логики в `ctx.describe()`. */
export interface RpcObjectDescription {
    /** Имя объекта (`Users`, `Blogs`, ...). */
    name: string
    /** Альтернативное имя объекта. */
    aliasName: string | null
    /** Комментарий для админки. */
    comment: string | null
    /** Произвольные метаданные. */
    meta: RpcObjectMeta & Record<string, unknown>
    /** Методы объекта. */
    methods: RpcMethodDescription[]
    /** @deprecated Используйте `comment`. */
    description?: string | null
}

/** Снимок реестра RPC-объектов и методов. */
export interface RpcDescription {
    /** Объекты бизнес-логики. */
    objects: RpcObjectDescription[]
}

/**
 * Контекст, передаваемый в `RpcMethodDefinition.handler`.
 *
 * Расширяется прикладником через `config.server.rpc.extendContext` +
 * module augmentation (`declare module '@tusten/core/server' { interface RpcContext {...} }`).
 */
export interface RpcContext {
    /** ID запроса (из `X-Request-Id` или сгенерирован tusten). */
    requestId: string
    /**
     * Описание зарегистрированных RPC-объектов и методов.
     *
     * Framework не регистрирует служебных RPC-методов сам: если приложению
     * нужен `System.Describe`, оно объявляет его в `server` (файл `*.meta.ts`)
     * и возвращает `ctx.describe()`.
     *
     * @returns снимок реестра.
     */
    describe: () => RpcDescription
    /**
     * JSON-RPC вызов через `Service` (изоморфный).
     *
     * На сервере — прямой вызов из реестра объектов (без HTTP).
     * На клиенте — `fetch('/service')`.
     * Для `isService: true` — единственный способ вызвать.
     */
    call: <R = unknown>(method: string, params?: unknown) => Promise<R>
    /** Расширения из `config.server.rpc.extendContext`. */
    [key: string]: unknown
}

/**
 * Описание одного RPC-метода.
 *
 * Поддерживает два формата параметров: новый (`RpcParameterDoc[]`) и
 * legacy Standard Schema. Смешивать их в одном методе нельзя.
 *
 * @template P тип параметров (после валидации).
 * @template R тип результата.
 */
export interface RpcMethodDefinition<P = unknown, R = unknown> {
    /**
     * Полное имя метода (`Users.List`). Обязательно для нового
     * array-формата `RpcObjectDefinition.methods`; для legacy record
     * вычисляется из имени объекта и ключа.
     */
    name?: string
    /** Альтернативное полное имя (`Users.Read`). */
    aliasName?: string
    /** Служебный метод: недоступен снаружи через `/service`. */
    isService?: boolean
    /** Комментарий для админки. */
    comment?: string
    /** @deprecated Используйте `comment`. */
    description?: string
    /** Схема параметров: новый docs-массив или Standard Schema. */
    params?: RpcParamsSchema<P> | RpcParameterDoc[]
    /** Описание результата. */
    result?: RpcResultDoc
    /**
     * Обработчик бизнес-логики.
     *
     * @param params валидированные live-параметры.
     * @param ctx контекст (requestId, call, расширения из `config.server.rpc.extendContext`).
     * @returns результат (сериализуется как `result` в JSON-RPC).
     */
    handler: (params: P, ctx: RpcContext) => R | Promise<R>
    /** Хук(и) перед handler'ом. */
    before?: RpcBeforeHook<P> | RpcBeforeHook<P>[]
    /** Хук(и) после handler'а (выполняются в обратном порядке). */
    after?: RpcAfterHook<P, R> | RpcAfterHook<P, R>[]
    /** Расширяемые метаданные (UI, аудит); не участвуют в обработке. */
    meta?: RpcMethodMeta & Record<string, unknown>
    /** @deprecated Используйте `isService`. */
    internal?: boolean
    /** @deprecated Auth остаётся существующей политикой выполнения. */
    auth?: AuthRequirement
}

/**
 * Описание объекта бизнес-логики (Users, Staff, Employees...).
 *
 * Имя уникально; методы объекта задаются в `methods`. Поддерживаются оба
 * формата: новый массив с полными именами и legacy record (`List`, `Read`,
 * ...). Вложенных объектов нет.
 */
export interface RpcObjectDefinition {
    /** Имя объекта: `[A-Za-z][A-Za-z0-9_]*`. */
    name: string
    /** Альтернативное имя объекта (`UserAlias`). */
    aliasName?: string
    /** Комментарий для админки. */
    comment?: string
    /** @deprecated Используйте `comment`. */
    description?: string
    /** Методы объекта: новый массив или legacy record. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    methods?: RpcMethodDefinition<any, any>[] | Record<string, RpcMethodDefinition<any, any>>
    /** Именованные типы для `{ kind: 'ref', name }`. */
    types?: Record<string, RpcTypeDoc>
    /** Расширяемые метаданные. */
    meta?: RpcObjectMeta & Record<string, unknown>
}

/** Опции RPC-слоя. */
export interface RpcOptions {
    /** Включён ли RPC. По умолчанию `true`. */
    enabled?: boolean
    /** URL endpoint. По умолчанию `/service`. */
    url?: string
    /**
     * Расширение контекста. Вызывается на каждый `/service` запрос и на каждый
     * `ctx.call` при SSR (чтобы контекст был изолирован).
     *
     * @param req Fastify-запрос (только на сервере).
     * @returns объект для мержа в `RpcContext`.
     */
    extendContext?: (req: unknown) => Promise<Record<string, unknown>> | Record<string, unknown>
}

/** Резолвнутые опции RPC. */
export interface ResolvedRpcOptions {
    enabled: boolean
    url: string
    extendContext?: (req: unknown) => Promise<Record<string, unknown>> | Record<string, unknown>
}

/** Изоморфный исполнитель JSON-RPC (регистрируется сервером в ALS). */
export type RpcExecutor = (payload: string, headers: Record<string, string>) => Promise<Response>
