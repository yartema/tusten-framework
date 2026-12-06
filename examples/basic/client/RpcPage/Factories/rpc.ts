import { Service, Slice } from '@tusten/core'
import type { FactoryImplementation } from '@tusten/core'

/** Описание типа из `System.Describe`. */
export interface RpcTypeInfo {
    /** `kind` типа. */
    kind: string
    /** Остальные поля (entity, fields, items, variants, ...). */
    [key: string]: unknown
}

/** Описание параметра метода. */
export interface RpcParamInfo {
    /** Имя параметра. */
    name: string
    /** Комментарий для UI. */
    comment?: string
    /** Обязателен ли параметр. */
    required?: boolean
    /** Тип значения. */
    type: RpcTypeInfo
    /** Значение по умолчанию. */
    default?: unknown
    /** Пример. */
    example?: unknown
    /** Расширяемые метаданные. */
    meta?: Record<string, unknown>
}

/** Описание результата. */
export interface RpcResultInfo {
    /** Комментарий. */
    comment?: string
    /** Тип результата. */
    type: RpcTypeInfo
}

/** Описание одного RPC-метода из `System.Describe`. */
export interface RpcMethodInfo {
    /** Полное имя метода (`Users.List`). */
    name: string
    /** Альтернативное полное имя. */
    aliasName: string | null
    /** Служебный метод. */
    isService: boolean
    /** Комментарий для админки. */
    comment: string | null
    /** Параметры. */
    params: RpcParamInfo[]
    /** Результат. */
    result: RpcResultInfo
    /** Наличие хуков. */
    hooks: { before: boolean; after: boolean }
    /** Расширяемые метаданные. */
    meta: Record<string, unknown>
}

/** Описание объекта бизнес-логики. */
export interface RpcObjectInfo {
    /** Имя объекта (`Users`, `Blogs`, ...). */
    name: string
    /** Альтернативное имя. */
    aliasName: string | null
    /** Комментарий для админки. */
    comment: string | null
    /** Произвольные метаданные. */
    meta: Record<string, unknown>
    /** Методы объекта. */
    methods: RpcMethodInfo[]
}

/** State страницы: снимок `System.Describe`. */
export interface RpcDescribeState {
    /** Объекты бизнес-логики. */
    objects: RpcObjectInfo[]
    /** Количество объектов. */
    objectCount: number
    /** Количество методов. */
    methodCount: number
}

/** Сервис без endpoint: вызываем прикладной `System.Describe`. */
const systemService = new Service()

/** Слайс с описанием RPC. */
export class RpcDescribeSlice extends Slice<RpcDescribeState> {}

/**
 * Фабрика `loadData`: забирает `System.Describe` через JSON-RPC.
 *
 * На SSR вызов идёт напрямую в реестр (без HTTP), на клиенте — в `/service`.
 */
export const RpcDescribeLoader: FactoryImplementation<RpcDescribeState> = {
    async loadData() {
        const result = await systemService.call<{ objects?: RpcObjectInfo[] }>('System.Describe', {}, { cache: 0 })
        const objects = result?.objects ?? []

        return {
            objects,
            objectCount: objects.length,
            methodCount: objects.reduce((count, object) => count + object.methods.length, 0),
        }
    },
    slice: RpcDescribeSlice,
}
