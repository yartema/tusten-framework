import { TustenError } from '../core/errors'
import type {
    RpcDescription,
    RpcMethodDefinition,
    RpcMethodDescription,
    RpcObjectDefinition,
    RpcParameterDoc,
    RpcResultDoc,
    RpcTypeDoc,
} from '../types'
import { normalizeRpcObject } from './rpc-schema'
import type { RpcNormalizedObject } from './rpc-schema'
import { describeRpcTypeDoc } from './rpc-types'

/** Зарегистрированный RPC-метод (объект + метод + полное имя). */
export interface RpcRegisteredMethod {
    /** Родительский объект. */
    object: RpcObjectDefinition
    /** Имя метода (`List`, `Read`, ...). */
    methodName: string
    /** Полное имя (`Users.List`). */
    fullName: string
    /** Определение метода. */
    method: RpcMethodDefinition<unknown, unknown>
    /** Именованные типы объекта (для `ref` и валидации). */
    namedTypes: Record<string, RpcTypeDoc>
    /** Все альтернативные имена (alias метода + alias объекта). */
    aliases: string[]
    /** Служебный метод (`isService` / legacy `internal`). */
    isService: boolean
}

/** Снимок auth-требования для `ctx.describe()`. */
type RpcAuthDescription = 'public' | 'user' | { roles: string[] }

/**
 * Реестр RPC-объектов и методов.
 *
 * Собирается сканером из `server/*.meta.ts`. Валидирует имена,
 * уникальность, alias-коллизии и наличие handler'а.
 *
 * Используется:
 *   - в `/service` (R3) — для диспетчеризации JSON-RPC;
 *   - в `ctx.call` (R6) — для прямого вызова handler'а.
 */
export class RpcRegistry {
    /** Объекты по каноническому имени. */
    private objects = new Map<string, RpcObjectDefinition>()

    /** Объекты по alias. */
    private objectAliases = new Map<string, RpcObjectDefinition>()

    /** Методы по каноническому полному имени (`Users.List`). */
    private methods = new Map<string, RpcRegisteredMethod>()

    /** Методы по alias (`UsersAlias.List`, `User.Get`). */
    private methodAliases = new Map<string, RpcRegisteredMethod>()

    /** Нормализованные объекты (для `describe`). */
    private normalized = new Map<string, RpcNormalizedObject>()

    /**
     * Регистрирует объект БЛ.
     *
     * Поддерживает новый массив методов и legacy record. Проверяет имена,
     * уникальность канонических имён и alias'ов (объектов и методов),
     * атомарность регистрации.
     *
     * @param obj определение объекта.
     * @throws {TustenError} при любой валидационной ошибке.
     */
    add(obj: RpcObjectDefinition): void {
        const normalized = normalizeRpcObject(obj)

        if (this.objects.has(obj.name) || this.objectAliases.has(obj.name)) {
            throw new TustenError(`Duplicate RPC object "${obj.name}"`)
        }
        if (obj.aliasName) {
            if (this.objects.has(obj.aliasName) || this.objectAliases.has(obj.aliasName)) {
                throw new TustenError(`Duplicate RPC object aliasName "${obj.aliasName}" (${obj.name})`)
            }
            if (obj.aliasName === obj.name) {
                throw new TustenError(`RPC object "${obj.name}": aliasName must differ from name`)
            }
        }

        const pendingCanonical = new Map<string, RpcRegisteredMethod>()
        const pendingAliases = new Map<string, RpcRegisteredMethod>()
        const claimed = new Set<string>()

        for (const entry of normalized.methods) {
            if (this.getMethod(entry.fullName) || claimed.has(entry.fullName)) {
                throw new TustenError(`Duplicate RPC method "${entry.fullName}"`)
            }
            claimed.add(entry.fullName)

            const aliases = [...entry.aliases]
            if (obj.aliasName) aliases.push(`${obj.aliasName}.${entry.methodName}`)

            for (const alias of aliases) {
                if (alias === entry.fullName) continue
                if (this.getMethod(alias) || claimed.has(alias)) {
                    throw new TustenError(`Duplicate RPC method alias "${alias}" (${entry.fullName})`)
                }
                claimed.add(alias)
            }

            const registered: RpcRegisteredMethod = {
                object: obj,
                methodName: entry.methodName,
                fullName: entry.fullName,
                method: entry.method,
                namedTypes: normalized.namedTypes,
                aliases,
                isService: entry.isService,
            }
            pendingCanonical.set(entry.fullName, registered)
            for (const alias of aliases) {
                if (alias !== entry.fullName) pendingAliases.set(alias, registered)
            }
        }

        this.objects.set(obj.name, obj)
        if (obj.aliasName) this.objectAliases.set(obj.aliasName, obj)
        this.normalized.set(obj.name, normalized)
        for (const [name, registered] of pendingCanonical) this.methods.set(name, registered)
        for (const [name, registered] of pendingAliases) this.methodAliases.set(name, registered)
    }

    /**
     * Объект по имени или alias.
     *
     * @param name имя объекта.
     * @returns определение или `undefined`.
     */
    get(name: string): RpcObjectDefinition | undefined {
        return this.objects.get(name) ?? this.objectAliases.get(name)
    }

    /**
     * Метод по полному имени или alias.
     *
     * @param fullName полное имя (`Users.List` / alias).
     * @returns зарегистрированный метод или `undefined`.
     */
    getMethod(fullName: string): RpcRegisteredMethod | undefined {
        return this.methods.get(fullName) ?? this.methodAliases.get(fullName)
    }

    /**
     * Список канонических полных имён методов (server-only).
     *
     * @returns массив имён.
     */
    listMethods(): string[] {
        return [...this.methods.keys()]
    }

    /**
     * Список канонических объектов.
     *
     * @returns массив определений.
     */
    listObjects(): RpcObjectDefinition[] {
        return [...this.objects.values()]
    }

    /**
     * Количество зарегистрированных объектов.
     *
     * @returns число объектов.
     */
    get size(): number {
        return this.objects.size
    }

    /**
     * Описание всех зарегистрированных объектов и методов.
     *
     * Возвращает данные для прикладного метода описания (например,
     * `System.Describe`): имена, alias, комментарии, параметры, результат,
     * флаг `isService`, наличие хуков и JSON-safe `meta`. **Handler'ы и хуки
     * не сериализуются**.
     *
     * @returns объект описания.
     */
    describe(): RpcDescription {
        const result: RpcDescription = { objects: [] }

        for (const normalized of this.normalized.values()) {
            const obj = normalized.def
            const methods: RpcMethodDescription[] = normalized.methods.map((entry) => {
                const method = entry.method
                const comment = method.comment ?? method.description ?? null
                const params = Array.isArray(method.params) ? normalizeParamDocs(method.params) : []
                const unknownResult: RpcResultDoc = { type: { kind: 'unknown' } }
                const resultDoc = method.result ? normalizeResultDoc(method.result) : unknownResult

                return {
                    name: entry.fullName,
                    aliasName: method.aliasName ?? null,
                    isService: entry.isService,
                    comment,
                    params,
                    result: resultDoc,
                    hooks: { before: entry.hasBefore, after: entry.hasAfter },
                    meta: method.meta ?? {},
                    fullName: entry.fullName,
                    description: comment,
                    hasParams: method.params !== undefined,
                    internal: entry.isService,
                    auth: describeAuth(method),
                }
            })

            result.objects.push({
                name: obj.name,
                aliasName: obj.aliasName ?? null,
                comment: normalized.comment,
                description: normalized.comment,
                meta: obj.meta ?? {},
                methods,
            })
        }

        return result
    }
}

/**
 * Нормализует auth для описания.
 *
 * @param method определение.
 * @returns описание auth.
 */
function describeAuth(method: RpcMethodDefinition<unknown, unknown>): RpcAuthDescription {
    if (method.auth === true) return 'user'
    if (method.auth && typeof method.auth === 'object' && 'roles' in method.auth) {
        return { roles: method.auth.roles }
    }
    return 'public'
}

/**
 * Нормализует docs параметров для `ctx.describe()`.
 *
 * @param params параметры.
 * @returns копия с нормализованными прикладными типами.
 */
function normalizeParamDocs(params: RpcParameterDoc[]): RpcParameterDoc[] {
    return params.map((param) => ({
        ...param,
        type: describeRpcTypeDoc(param.type),
    }))
}

/**
 * Нормализует описание результата для `ctx.describe()`.
 *
 * @param result результат.
 * @returns копия с нормализованными прикладными типами.
 */
function normalizeResultDoc(result: RpcResultDoc): RpcResultDoc {
    return {
        ...result,
        type: describeRpcTypeDoc(result.type),
    }
}
