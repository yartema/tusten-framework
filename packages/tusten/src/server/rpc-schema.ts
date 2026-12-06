import { TustenError } from '../core/errors'
import type {
    RpcMethodDefinition,
    RpcObjectDefinition,
    RpcParameterDoc,
    RpcParamsSchema,
    RpcResultDoc,
    RpcTypeDoc,
} from '../types'
import { isRpcTypeKindKnown } from './rpc-types'

/** Имя объекта/сегмента метода: `[A-Za-z][A-Za-z0-9_]*`. */
export const RPC_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/

/** Полное имя метода: `Object.Method`. */
export const RPC_FULL_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*\.[A-Za-z][A-Za-z0-9_]*$/

/** Нормализованный метод объекта. */
export interface RpcNormalizedMethod {
    /** Исходное определение. */
    method: RpcMethodDefinition<unknown, unknown>
    /** Полное имя (`Users.List`). */
    fullName: string
    /** Короткое имя (`List`). */
    methodName: string
    /** Альтернативные полные имена самого метода (без учёта alias объекта). */
    aliases: string[]
    /** Служебный метод. */
    isService: boolean
    /** Есть ли `before`-хуки. */
    hasBefore: boolean
    /** Есть ли `after`-хуки. */
    hasAfter: boolean
}

/** Нормализованный объект БЛ. */
export interface RpcNormalizedObject {
    /** Исходное определение. */
    def: RpcObjectDefinition
    /** Комментарий (`comment` или legacy `description`). */
    comment: string | null
    /** Именованные типы для `ref`. */
    namedTypes: Record<string, RpcTypeDoc>
    /** Методы в порядке объявления. */
    methods: RpcNormalizedMethod[]
}

/**
 * Проверяет, что значение — plain-объект.
 *
 * @param value значение.
 * @returns `true` для `{}` и `Object.create(null)`.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (value === null || typeof value !== 'object') return false
    const proto = Object.getPrototypeOf(value)
    return proto === Object.prototype || proto === null
}

/**
 * Проверяет JSON-safety значения (для `meta`).
 *
 * @param value значение.
 * @param path путь для сообщения.
 * @param seen контекст циклов.
 * @throws {TustenError} если встретилась функция/класс/`Map`/`Set`/`undefined`/цикл.
 */
export function assertJsonSafe(value: unknown, path: string, seen = new WeakSet<object>()): void {
    if (value === undefined) {
        throw new TustenError(`RPC meta at "${path}" must be JSON-safe: undefined is not allowed`)
    }
    if (value === null) return

    const type = typeof value
    if (type === 'string' || type === 'boolean') return
    if (type === 'number') {
        if (!Number.isFinite(value as number)) {
            throw new TustenError(`RPC meta at "${path}" must be JSON-safe: non-finite number`)
        }
        return
    }
    if (type === 'function' || type === 'symbol' || type === 'bigint') {
        throw new TustenError(`RPC meta at "${path}" must be JSON-safe: ${type} is not allowed`)
    }
    if (type !== 'object') return

    const object = value as object
    if (seen.has(object)) {
        throw new TustenError(`RPC meta at "${path}" must be JSON-safe: cyclic reference`)
    }
    // `seen` — стек рекурсии, а не глобальный набор: одна и та же ссылка в
    // двух ветках JSON-safe (JSON.stringify просто продублирует объект).
    seen.add(object)
    try {
        if (Array.isArray(object)) {
            for (let index = 0; index < object.length; index++) {
                assertJsonSafe(object[index], `${path}[${index}]`, seen)
            }
            return
        }

        if (!isPlainObject(object)) {
            const name = object.constructor?.name ?? 'class'
            throw new TustenError(`RPC meta at "${path}" must be JSON-safe: ${name} is not allowed`)
        }

        for (const [key, item] of Object.entries(object)) {
            assertJsonSafe(item, `${path}.${key}`, seen)
        }
    } finally {
        seen.delete(object)
    }
}

/**
 * Проверяет meta-объект и все вложенные параметры/поля/результаты.
 *
 * @param def определение объекта.
 * @throws {TustenError} при невалидном meta или типе.
 */
export function validateRpcObject(def: RpcObjectDefinition): void {
    if (!def || typeof def !== 'object') {
        throw new TustenError('RPC object must be an object')
    }
    if (typeof def.name !== 'string' || !RPC_NAME_RE.test(def.name)) {
        throw new TustenError(`Invalid RPC object name "${String(def.name)}": must match [A-Za-z][A-Za-z0-9_]*`)
    }
    if (def.aliasName !== undefined) {
        if (typeof def.aliasName !== 'string' || !RPC_NAME_RE.test(def.aliasName)) {
            throw new TustenError(
                `Invalid RPC object aliasName "${String(def.aliasName)}" (${def.name}): must match [A-Za-z][A-Za-z0-9_]*`,
            )
        }
        if (def.aliasName === def.name) {
            throw new TustenError(`RPC object "${def.name}": aliasName must differ from name`)
        }
    }

    if (def.meta !== undefined) assertJsonSafe(def.meta, `${def.name}.meta`)

    const namedTypes = def.types ?? {}
    if (def.types !== undefined) {
        if (!isPlainObject(def.types)) {
            throw new TustenError(`RPC object "${def.name}": "types" must be an object`)
        }
        for (const [name, type] of Object.entries(def.types)) {
            if (!RPC_NAME_RE.test(name)) {
                throw new TustenError(`RPC object "${def.name}": invalid named type "${name}"`)
            }
            validateRpcTypeDoc(type, namedTypes, `${def.name}.types.${name}`)
        }
    }

    const methods = def.methods
    if (methods === undefined) return
    if (Array.isArray(methods)) {
        const seen = new Set<string>()
        for (let index = 0; index < methods.length; index++) {
            const method = methods[index]
            if (!method || typeof method !== 'object') {
                throw new TustenError(`RPC object "${def.name}": methods[${index}] must be an object`)
            }
            if (typeof method.name !== 'string' || !method.name) {
                throw new TustenError(
                    `RPC object "${def.name}": methods[${index}] must have a full "name" (${def.name}.Method)`,
                )
            }
            const prefix = `${def.name}.`
            if (!method.name.startsWith(prefix)) {
                throw new TustenError(
                    `RPC method "${method.name}" must belong to object "${def.name}" (expected prefix "${prefix}")`,
                )
            }
            const methodName = method.name.slice(prefix.length)
            if (!RPC_NAME_RE.test(methodName)) {
                throw new TustenError(`Invalid RPC method name "${method.name}": must be "${def.name}.Method"`)
            }
            if (seen.has(methodName)) {
                throw new TustenError(`Duplicate RPC method "${method.name}" in object "${def.name}"`)
            }
            seen.add(methodName)
            validateRpcMethod(method, def, methodName, namedTypes)
        }
        return
    }

    if (!isPlainObject(methods)) {
        throw new TustenError(`RPC object "${def.name}": "methods" must be an array or object`)
    }
    for (const [methodName, method] of Object.entries(methods)) {
        if (!RPC_NAME_RE.test(methodName)) {
            throw new TustenError(
                `Invalid RPC method name "${def.name}.${methodName}": must match [A-Za-z][A-Za-z0-9_]*`,
            )
        }
        if (!method || typeof method !== 'object') {
            throw new TustenError(`RPC method "${def.name}.${methodName}" must be an object`)
        }
        validateRpcMethod(method, def, methodName, namedTypes)
    }
}

/**
 * Нормализует объект: приводит legacy record к массиву методов, но не
 * меняет исходное определение.
 *
 * @param def определение объекта.
 * @returns нормализованный объект.
 * @throws {TustenError} при невалидной структуре.
 */
export function normalizeRpcObject(def: RpcObjectDefinition): RpcNormalizedObject {
    validateRpcObject(def)

    const namedTypes = def.types ?? {}
    const methods: RpcNormalizedMethod[] = []

    if (Array.isArray(def.methods)) {
        for (const method of def.methods) {
            const methodName = method.name!.slice(def.name.length + 1)
            methods.push(normalizeMethod(method, def.name, methodName, namedTypes))
        }
    } else {
        for (const [methodName, method] of Object.entries(def.methods ?? {})) {
            methods.push(normalizeMethod(method, def.name, methodName, namedTypes))
        }
    }

    return {
        def,
        comment: def.comment ?? def.description ?? null,
        namedTypes,
        methods,
    }
}

/**
 * Проверяет один метод объекта.
 *
 * @param method определение метода.
 * @param object родительский объект.
 * @param methodName короткое имя.
 * @param namedTypes именованные типы объекта.
 */
function validateRpcMethod(
    method: RpcMethodDefinition<unknown, unknown>,
    object: RpcObjectDefinition,
    methodName: string,
    namedTypes: Record<string, RpcTypeDoc>,
): void {
    const fullName = `${object.name}.${methodName}`

    if (method.name !== undefined && method.name !== fullName) {
        throw new TustenError(`RPC method "${fullName}": "name" is "${method.name}", expected full name "${fullName}"`)
    }
    if (typeof method.handler !== 'function') {
        throw new TustenError(`RPC method "${fullName}": handler is not a function`)
    }
    if (method.aliasName !== undefined) {
        if (typeof method.aliasName !== 'string' || !RPC_FULL_NAME_RE.test(method.aliasName)) {
            throw new TustenError(
                `Invalid RPC method aliasName "${String(method.aliasName)}" (${fullName}): expected "Object.Method"`,
            )
        }
        if (method.aliasName === fullName) {
            throw new TustenError(`RPC method "${fullName}": aliasName must differ from name`)
        }
    }

    if (method.params !== undefined) {
        if (Array.isArray(method.params)) {
            const seen = new Set<string>()
            method.params.forEach((param, index) => {
                validateRpcParameterDoc(param, namedTypes, `${fullName}.params[${index}]`)
                if (seen.has(param.name)) {
                    throw new TustenError(`RPC method "${fullName}": duplicate parameter "${param.name}"`)
                }
                seen.add(param.name)
            })
        } else if (!isStandardSchema(method.params)) {
            throw new TustenError(
                `RPC method "${fullName}": "params" must be a RpcParameterDoc[] or a Standard Schema object`,
            )
        }
    }

    if (method.result !== undefined) {
        validateRpcResultDoc(method.result, namedTypes, `${fullName}.result`)
    }

    for (const [hookName, hooks] of [
        ['before', method.before],
        ['after', method.after],
    ] as const) {
        if (hooks === undefined) continue
        const list = Array.isArray(hooks) ? hooks : [hooks]
        for (let index = 0; index < list.length; index++) {
            if (typeof list[index] !== 'function') {
                throw new TustenError(`RPC method "${fullName}": ${hookName}[${index}] is not a function`)
            }
        }
    }

    if (method.meta !== undefined) assertJsonSafe(method.meta, `${fullName}.meta`)
}

/**
 * Проверяет описание параметра.
 *
 * @param param описание.
 * @param namedTypes именованные типы.
 * @param path путь.
 */
function validateRpcParameterDoc(param: RpcParameterDoc, namedTypes: Record<string, RpcTypeDoc>, path: string): void {
    if (!param || typeof param !== 'object') {
        throw new TustenError(`RPC ${path}: parameter must be an object`)
    }
    if (typeof param.name !== 'string' || !param.name) {
        throw new TustenError(`RPC ${path}: parameter "name" must be a non-empty string`)
    }
    if (!param.type || typeof param.type !== 'object') {
        throw new TustenError(`RPC ${path}.${param.name}: "type" is required`)
    }
    if (param.meta !== undefined) assertJsonSafe(param.meta, `${path}.${param.name}.meta`)
    validateFieldDocList([param], namedTypes, path)
}

/**
 * Проверяет описание результата.
 *
 * @param result описание.
 * @param namedTypes именованные типы.
 * @param path путь.
 */
function validateRpcResultDoc(result: RpcResultDoc, namedTypes: Record<string, RpcTypeDoc>, path: string): void {
    if (!result || typeof result !== 'object') {
        throw new TustenError(`RPC ${path}: result must be an object`)
    }
    if (!result.type || typeof result.type !== 'object') {
        throw new TustenError(`RPC ${path}: "type" is required`)
    }
    if (result.meta !== undefined) assertJsonSafe(result.meta, `${path}.meta`)
    validateRpcTypeDoc(result.type, namedTypes, `${path}.type`)
}

/**
 * Проверяет список полей объекта/записи.
 *
 * @param fields поля.
 * @param namedTypes именованные типы.
 * @param path путь.
 */
function validateFieldDocList(
    fields: Array<{ name: string; type: RpcTypeDoc; meta?: Record<string, unknown> }>,
    namedTypes: Record<string, RpcTypeDoc>,
    path: string,
): void {
    if (!Array.isArray(fields)) {
        throw new TustenError(`RPC ${path}: expected an array of fields`)
    }
    const seen = new Set<string>()
    for (let index = 0; index < fields.length; index++) {
        const field = fields[index]
        if (!field || typeof field !== 'object') {
            throw new TustenError(`RPC ${path}.fields[${index}] must be an object`)
        }
        if (typeof field.name !== 'string' || !field.name) {
            throw new TustenError(`RPC ${path}.fields[${index}]: "name" must be a non-empty string`)
        }
        if (seen.has(field.name)) {
            throw new TustenError(`RPC ${path}: duplicate field "${field.name}"`)
        }
        seen.add(field.name)
        const required = (field as { required?: unknown }).required
        if (required !== undefined && typeof required !== 'boolean') {
            throw new TustenError(`RPC ${path}.${field.name}: "required" must be boolean`)
        }
        if (field.meta !== undefined) assertJsonSafe(field.meta, `${path}.${field.name}.meta`)
        validateRpcTypeDoc(field.type, namedTypes, `${path}.${field.name}.type`)
    }
}

/**
 * Проверяет описание типа и наличие зарегистрированных прикладных типов.
 *
 * @param type описание.
 * @param namedTypes именованные типы.
 * @param path путь.
 * @throws {TustenError} если структура невалидна или прикладной тип не зарегистрирован.
 */
export function validateRpcTypeDoc(type: RpcTypeDoc, namedTypes: Record<string, RpcTypeDoc>, path: string): void {
    if (!type || typeof type !== 'object') {
        throw new TustenError(`RPC ${path}: type must be an object`)
    }
    const kind = (type as { kind?: unknown }).kind
    if (typeof kind !== 'string' || !kind) {
        throw new TustenError(`RPC ${path}: "kind" must be a non-empty string`)
    }

    if (!isRpcTypeKindKnown(kind)) {
        throw new TustenError(
            `RPC ${path}: unknown type kind "${kind}". Register it with registerRpcType({ kind: "${kind}", ... })`,
        )
    }
    // Описание типа тоже уезжает в `ctx.describe()` и на `/rpc`, поэтому оно
    // обязано быть JSON-safe (без функций, классов и циклов).
    assertJsonSafe(type, path)

    switch (kind) {
        case 'integer': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'integer' }>
            if (doc.size !== undefined && doc.size !== 32 && doc.size !== 64) {
                throw new TustenError(`RPC ${path}: integer "size" must be 32 or 64`)
            }
            if (doc.min !== undefined && typeof doc.min !== 'number') {
                throw new TustenError(`RPC ${path}: integer "min" must be a number`)
            }
            if (doc.max !== undefined && typeof doc.max !== 'number') {
                throw new TustenError(`RPC ${path}: integer "max" must be a number`)
            }
            break
        }
        case 'number': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'number' }>
            if (doc.min !== undefined && typeof doc.min !== 'number') {
                throw new TustenError(`RPC ${path}: number "min" must be a number`)
            }
            if (doc.max !== undefined && typeof doc.max !== 'number') {
                throw new TustenError(`RPC ${path}: number "max" must be a number`)
            }
            break
        }
        case 'object': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'object' }>
            if (!Array.isArray(doc.fields)) {
                throw new TustenError(`RPC ${path}: object type requires "fields" array`)
            }
            if (doc.additional !== undefined && !['strip', 'reject', 'allow'].includes(doc.additional)) {
                throw new TustenError(`RPC ${path}: invalid "additional" policy "${String(doc.additional)}"`)
            }
            validateFieldDocList(doc.fields, namedTypes, path)
            break
        }
        case 'array': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'array' }>
            validateRpcTypeDoc(doc.items, namedTypes, `${path}.items`)
            break
        }
        case 'record': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'record' }>
            if (doc.fields !== undefined) validateFieldDocList(doc.fields, namedTypes, path)
            break
        }
        case 'recordset': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'recordset' }>
            if (doc.fields !== undefined) validateFieldDocList(doc.fields, namedTypes, path)
            if (doc.meta !== undefined) validateFieldDocList(doc.meta, namedTypes, `${path}.meta`)
            break
        }
        case 'union': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'union' }>
            if (!Array.isArray(doc.variants) || doc.variants.length === 0) {
                throw new TustenError(`RPC ${path}: union type requires non-empty "variants" array`)
            }
            doc.variants.forEach((variant, index) =>
                validateRpcTypeDoc(variant, namedTypes, `${path}.variants[${index}]`),
            )
            break
        }
        case 'enum': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'enum' }>
            if (!Array.isArray(doc.values) || doc.values.length === 0) {
                throw new TustenError(`RPC ${path}: enum type requires non-empty "values" array`)
            }
            if (!doc.values.every((value) => typeof value === 'string' || typeof value === 'number')) {
                throw new TustenError(`RPC ${path}: enum values must be strings or numbers`)
            }
            break
        }
        case 'literal': {
            const value = (type as { value?: unknown }).value
            if (!['string', 'number', 'boolean'].includes(typeof value) && value !== null) {
                throw new TustenError(`RPC ${path}: literal value must be string/number/boolean/null`)
            }
            if (typeof value === 'number' && !Number.isFinite(value)) {
                throw new TustenError(`RPC ${path}: literal number must be finite`)
            }
            break
        }
        case 'ref': {
            const name = (type as { name?: unknown }).name
            if (typeof name !== 'string' || !name) {
                throw new TustenError(`RPC ${path}: ref requires "name"`)
            }
            if (!(name in namedTypes)) {
                throw new TustenError(`RPC ${path}: unresolved type ref "${name}"`)
            }
            break
        }
        default:
            // Прикладной тип не имеет обязательной структуры: за его
            // валидацию отвечает registerRpcType.
            break
    }
}

/**
 * Проверяет, что значение — Standard Schema.
 *
 * @param value значение.
 * @returns `true` для схемы.
 */
export function isStandardSchema(value: unknown): value is RpcParamsSchema<unknown> {
    return (
        !!value &&
        typeof value === 'object' &&
        '~standard' in value &&
        typeof (value as { '~standard'?: { validate?: unknown } })['~standard']?.validate === 'function'
    )
}

/**
 * Проверяет, что `params` — новый docs-массив.
 *
 * @param value параметры метода.
 * @returns `true` для `RpcParameterDoc[]`.
 */
export function isRpcParameterDocs(value: unknown): value is RpcParameterDoc[] {
    return Array.isArray(value)
}

/**
 * Нормализует один метод.
 *
 * @param method определение.
 * @param objectName имя объекта.
 * @param methodName короткое имя.
 * @param _namedTypes именованные типы (для будущих проверок).
 * @returns нормализованный метод.
 */
function normalizeMethod(
    method: RpcMethodDefinition<unknown, unknown>,
    objectName: string,
    methodName: string,
    _namedTypes: Record<string, RpcTypeDoc>,
): RpcNormalizedMethod {
    const fullName = `${objectName}.${methodName}`
    return {
        method,
        fullName,
        methodName,
        aliases: method.aliasName ? [method.aliasName] : [],
        isService: method.isService === true || method.internal === true,
        hasBefore: hasHooks(method.before),
        hasAfter: hasHooks(method.after),
    }
}

/**
 * Есть ли хуки.
 *
 * @param hooks хук(и).
 * @returns `true`, если задан хотя бы один.
 */
function hasHooks(hooks: unknown): boolean {
    if (hooks === undefined) return false
    return Array.isArray(hooks) ? hooks.length > 0 : typeof hooks === 'function'
}

export { isPlainObject }
