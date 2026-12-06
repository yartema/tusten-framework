import { Query } from '../entity/query'
import { reviveValue } from '../entity/codec'
import { isQuery, isRecord, isRecordSet } from '../entity/guards'
import { Record as EntityRecord } from '../entity/record'
import { RecordSet } from '../entity/record-set'
import type { RpcFieldDoc, RpcParameterDoc, RpcResultDoc, RpcTypeDoc, RpcValidationIssue } from '../types'
import { getRpcTypeHandler } from './rpc-types'
import { isPlainObject } from './rpc-schema'

/** Результат структурной валидации параметров. */
export interface RpcParamsValidationResult {
    /** Live-значение для handler'а. */
    value: unknown
    /** Ошибки (пусто — успех). */
    issues: RpcValidationIssue[]
}

/** Документ поля/параметра (общая форма). */
type AnyFieldDoc = RpcFieldDoc | RpcParameterDoc

/** Режим валидации полей записи. */
type FieldMode = 'params' | 'result'

/**
 * Строит путь до вложенного значения.
 *
 * @param path родительский путь (может быть пустым).
 * @param key имя поля.
 * @returns путь.
 */
function joinPath(path: string, key: string): string {
    return path ? `${path}.${key}` : key
}

/**
 * Человекочитаемое имя типа значения.
 *
 * @param value значение.
 * @returns имя для `received`.
 */
function receivedType(value: unknown): string {
    if (value === null) return 'null'
    if (value === undefined) return 'undefined'
    if (isRecord(value)) return 'record'
    if (isRecordSet(value)) return 'recordset'
    if (isQuery(value)) return 'query'
    if (Array.isArray(value)) return 'array'
    if (value instanceof Date) return 'date'
    return typeof value
}

/**
 * Создаёт issue.
 *
 * @param path путь.
 * @param code код.
 * @param expected ожидаемый тип.
 * @param value фактическое значение.
 * @param message сообщение.
 * @returns issue.
 */
function issue(
    path: string,
    code: RpcValidationIssue['code'],
    expected: string,
    value: unknown,
    message: string,
): RpcValidationIssue {
    return { path, code, expected, received: receivedType(value), message }
}

/**
 * Проверяет JSON-safe значение (для `{ kind: 'json' }`).
 *
 * @param value значение.
 * @param seen контекст циклов.
 * @returns `false` для undefined/функций/`Map`/`Set`/циклов/`NaN`.
 */
function isJsonSafe(value: unknown, seen = new WeakSet<object>()): boolean {
    if (value === null) return true
    const type = typeof value
    if (type === 'string' || type === 'boolean') return true
    if (type === 'number') return Number.isFinite(value as number)
    if (type === 'undefined' || type === 'function' || type === 'symbol' || type === 'bigint') return false
    if (type !== 'object') return true

    const object = value as object
    if (seen.has(object)) return false
    // Стек рекурсии, а не глобальный набор: повторные ссылки JSON-safe.
    seen.add(object)
    try {
        if (Array.isArray(object)) {
            for (let index = 0; index < object.length; index++) {
                if (!isJsonSafe(object[index], seen)) return false
            }
            return true
        }
        if (!isPlainObject(object)) return false
        return Object.values(object).every((item) => isJsonSafe(item, seen))
    } finally {
        seen.delete(object)
    }
}

/**
 * Валидирует и декодирует параметры нового формата.
 *
 * @param docs описание параметров.
 * @param input сырые/живые параметры.
 * @param namedTypes именованные типы объекта.
 * @returns live-значение и issues.
 */
export function validateRpcParams(
    docs: RpcParameterDoc[],
    input: unknown,
    namedTypes: Record<string, RpcTypeDoc>,
): RpcParamsValidationResult {
    const issues: RpcValidationIssue[] = []
    const raw = input === undefined || input === null ? {} : input

    if (!isPlainObject(raw)) {
        issues.push(issue('', 'invalid_type', 'object', input, 'Ожидался объект параметров'))
        return { value: input, issues }
    }

    const value = validateFields(docs, raw, '', namedTypes, issues, 'strip')
    return { value, issues }
}

/**
 * Валидирует результат по описанию (dev-режим).
 *
 * @param result описание результата.
 * @param value результат handler'а.
 * @param namedTypes именованные типы объекта.
 * @returns issues.
 */
export function validateRpcResult(
    result: RpcResultDoc,
    value: unknown,
    namedTypes: Record<string, RpcTypeDoc>,
): RpcValidationIssue[] {
    const issues: RpcValidationIssue[] = []
    validateValue(result.type, value, '$result', namedTypes, issues, 'result')
    return issues
}

/**
 * Валидирует набор полей/параметров.
 *
 * @param docs описания.
 * @param input исходный объект.
 * @param path путь.
 * @param namedTypes именованные типы.
 * @param issues накопитель ошибок.
 * @param unknownPolicy политика неизвестных полей.
 * @returns объект для handler'а.
 */
function validateFields(
    docs: AnyFieldDoc[],
    input: Record<string, unknown>,
    path: string,
    namedTypes: Record<string, RpcTypeDoc>,
    issues: RpcValidationIssue[],
    unknownPolicy: 'strip' | 'reject' | 'allow',
): Record<string, unknown> {
    const result: Record<string, unknown> = {}
    const known = new Set<string>()

    for (const doc of docs) {
        known.add(doc.name)
        const fieldPath = joinPath(path, doc.name)
        const value = input[doc.name]

        if (value === undefined) {
            if (doc.default !== undefined) result[doc.name] = reviveValue(doc.default)
            else if (doc.required !== false) {
                issues.push(
                    issue(fieldPath, 'required', displayType(doc.type), value, 'Обязательный параметр отсутствует'),
                )
            }
            continue
        }

        result[doc.name] = validateValue(doc.type, value, fieldPath, namedTypes, issues, 'params', doc.name)
    }

    for (const [key, value] of Object.entries(input)) {
        if (known.has(key)) continue
        const fieldPath = joinPath(path, key)
        if (unknownPolicy === 'reject') {
            issues.push(issue(fieldPath, 'unknown_field', 'unknown', value, 'Неизвестное поле'))
        } else if (unknownPolicy === 'allow') {
            result[key] = reviveValue(value)
        }
    }

    return result
}

/**
 * Валидирует и декодирует значение по описанию типа.
 *
 * @param type описание.
 * @param value значение.
 * @param path путь.
 * @param namedTypes именованные типы.
 * @param issues накопитель ошибок.
 * @param mode режим полей записи.
 * @param fieldName имя поля (для сообщений).
 * @returns live/plain значение.
 */
function validateValue(
    type: RpcTypeDoc,
    value: unknown,
    path: string,
    namedTypes: Record<string, RpcTypeDoc>,
    issues: RpcValidationIssue[],
    mode: FieldMode,
    fieldName?: string,
): unknown {
    const kind = (type as { kind?: unknown }).kind
    if (typeof kind !== 'string') {
        issues.push(issue(path, 'invalid_type', 'unknown', value, 'Некорректное описание типа'))
        return value
    }

    switch (kind) {
        case 'string':
            if (typeof value !== 'string') {
                addTypeIssue(issues, path, 'STRING', value, 'Ожидалась строка')
                return value
            }
            return value

        case 'integer': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'integer' }>
            const expected = doc.size === 32 ? 'INT32' : 'INT64'
            if (typeof value !== 'number' || !Number.isInteger(value)) {
                addTypeIssue(issues, path, expected, value, 'Ожидалось целое число')
                return value
            }
            if (doc.size === 32 && (value < -2147483648 || value > 2147483647)) {
                addTypeIssue(issues, path, 'INT32', value, 'Число вне диапазона INT32')
                return value
            }
            if (doc.min !== undefined && value < doc.min) {
                addTypeIssue(issues, path, expected, value, `Значение меньше минимума ${doc.min}`)
            } else if (doc.max !== undefined && value > doc.max) {
                addTypeIssue(issues, path, expected, value, `Значение больше максимума ${doc.max}`)
            }
            return value
        }

        case 'number': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'number' }>
            if (typeof value !== 'number' || !Number.isFinite(value)) {
                addTypeIssue(issues, path, 'NUMBER', value, 'Ожидалось число')
                return value
            }
            if (doc.min !== undefined && value < doc.min) {
                addTypeIssue(issues, path, 'NUMBER', value, `Значение меньше минимума ${doc.min}`)
            } else if (doc.max !== undefined && value > doc.max) {
                addTypeIssue(issues, path, 'NUMBER', value, `Значение больше максимума ${doc.max}`)
            }
            return value
        }

        case 'boolean':
            if (typeof value !== 'boolean') {
                addTypeIssue(issues, path, 'BOOLEAN', value, 'Ожидалось логическое значение')
                return value
            }
            return value

        case 'uuid':
            if (
                typeof value !== 'string' ||
                !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
            ) {
                addTypeIssue(issues, path, 'UUID', value, 'Ожидался UUID')
                return value
            }
            return value

        case 'date':
            if (!(value instanceof Date) && (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))) {
                addTypeIssue(issues, path, 'DATE', value, 'Ожидалась дата (YYYY-MM-DD)')
                return value
            }
            return value

        case 'datetime':
            if (!(value instanceof Date) && (typeof value !== 'string' || Number.isNaN(Date.parse(value)))) {
                addTypeIssue(issues, path, 'DATETIME', value, 'Ожидались дата-время')
                return value
            }
            return value

        case 'time':
            if (typeof value !== 'string' || !/^\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)) {
                addTypeIssue(issues, path, 'TIME', value, 'Ожидалось время (HH:mm[:ss])')
                return value
            }
            return value

        case 'null':
            if (value !== null) addTypeIssue(issues, path, 'NULL', value, 'Ожидался null')
            return value

        case 'json':
            if (!isJsonSafe(value)) {
                addTypeIssue(issues, path, 'JSON', value, 'Ожидалось JSON-safe значение')
                return value
            }
            return reviveValue(value)

        case 'unknown':
            return reviveValue(value)

        case 'literal': {
            const expected = (type as Extract<RpcTypeDoc, { kind: 'literal' }>).value
            if (!Object.is(value, expected)) {
                issues.push(
                    issue(
                        path,
                        'invalid_literal',
                        JSON.stringify(expected),
                        value,
                        `Ожидалось значение ${String(expected)}`,
                    ),
                )
            }
            return value
        }

        case 'enum': {
            const values = (type as Extract<RpcTypeDoc, { kind: 'enum' }>).values
            if (!values.includes(value as string | number)) {
                issues.push(issue(path, 'invalid_enum', values.join(' | '), value, 'Значение вне перечисления'))
            }
            return value
        }

        case 'object': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'object' }>
            if (!isPlainObject(value)) {
                addTypeIssue(issues, path, 'OBJECT', value, 'Ожидался объект')
                return value
            }
            return validateFields(doc.fields, value, path, namedTypes, issues, doc.additional ?? 'strip')
        }

        case 'array': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'array' }>
            if (!Array.isArray(value)) {
                addTypeIssue(issues, path, 'ARRAY', value, 'Ожидался массив')
                return value
            }
            return value.map((item, index) =>
                validateValue(doc.items, item, `${path}[${index}]`, namedTypes, issues, mode),
            )
        }

        case 'record': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'record' }>
            const revived = reviveValue<unknown>(value)
            if (isRecord(revived)) {
                validateRecordFields(
                    doc.fields,
                    revived.getRawData() as Record<string, unknown>,
                    path,
                    namedTypes,
                    issues,
                    mode,
                )
                return revived
            }
            if (isPlainObject(revived)) {
                validateRecordFields(doc.fields, revived, path, namedTypes, issues, mode)
                return EntityRecord.fromObject(revived)
            }
            addTypeIssue(issues, path, 'RECORD', value, 'Ожидалась запись (Record)')
            return value
        }

        case 'recordset': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'recordset' }>
            const revived = reviveValue<unknown>(value)
            if (isRecordSet(revived)) {
                validateRecordSetFields(doc.fields, revived, path, namedTypes, issues, mode)
                return revived
            }
            if (Array.isArray(revived)) {
                if (doc.fields && revived.length > 0 && isPlainObject(revived[0])) {
                    validateRecordFields(doc.fields, revived[0], path, namedTypes, issues, mode)
                }
                return RecordSet.fromArray(revived as object[])
            }
            addTypeIssue(issues, path, 'RECORDSET', value, 'Ожидалась коллекция записей (RecordSet)')
            return value
        }

        case 'query': {
            const revived = reviveValue<unknown>(value)
            if (isQuery(revived)) return revived
            if (isPlainObject(revived)) {
                try {
                    return Query.fromParams(revived as never)
                } catch {
                    addTypeIssue(issues, path, 'QUERY', value, 'Некорректные параметры запроса')
                    return value
                }
            }
            addTypeIssue(issues, path, 'QUERY', value, 'Ожидался запрос (Query)')
            return value
        }

        case 'ref': {
            const name = (type as Extract<RpcTypeDoc, { kind: 'ref' }>).name
            const resolved = namedTypes[name]
            if (!resolved) {
                issues.push(issue(path, 'invalid_type', `ref:${name}`, value, `Неразрешённая ссылка типа "${name}"`))
                return value
            }
            return validateValue(resolved, value, path, namedTypes, issues, mode, fieldName)
        }

        case 'union': {
            const doc = type as Extract<RpcTypeDoc, { kind: 'union' }>
            for (const variant of doc.variants) {
                const localIssues: RpcValidationIssue[] = []
                const decoded = validateValue(variant, value, path, namedTypes, localIssues, mode, fieldName)
                if (localIssues.length === 0) return decoded
            }
            issues.push(issue(path, 'invalid_type', 'UNION', value, 'Значение не подходит ни одному варианту union'))
            return value
        }

        default: {
            const handler = getRpcTypeHandler(kind)
            if (!handler) {
                issues.push(issue(path, 'invalid_type', kind, value, `Тип "${kind}" не зарегистрирован`))
                return value
            }
            // Тип без собственного validate ведёт себя как `unknown`:
            // проверяется только JSON-safe значение.
            if (!handler.validate) {
                if (!isJsonSafe(value)) {
                    addTypeIssue(issues, path, 'JSON', value, 'Ожидалось JSON-safe значение')
                    return value
                }
                return reviveValue(value)
            }
            const customIssues = handler.validate(value, { path, type }) ?? []
            issues.push(...customIssues)
            return reviveValue(value)
        }
    }
}

/**
 * Добавляет issue о неверном типе.
 *
 * @param issues накопитель.
 * @param path путь.
 * @param expected ожидаемый тип.
 * @param value значение.
 * @param message сообщение.
 */
function addTypeIssue(
    issues: RpcValidationIssue[],
    path: string,
    expected: string,
    value: unknown,
    message: string,
): void {
    issues.push(issue(path, 'invalid_type', expected, value, message))
}

/**
 * Имя типа для сообщения о required.
 *
 * @param type описание.
 * @returns имя типа.
 */
function displayType(type: RpcTypeDoc): string {
    const kind = (type as { kind?: unknown }).kind
    return typeof kind === 'string' ? kind.toUpperCase() : 'UNKNOWN'
}

/**
 * Валидирует документированные поля записи (без required-проверок).
 *
 * @param fields описания полей.
 * @param data данные записи.
 * @param path путь.
 * @param namedTypes именованные типы.
 * @param issues накопитель.
 * @param mode режим.
 */
function validateRecordFields(
    fields: RpcFieldDoc[] | undefined,
    data: Record<string, unknown>,
    path: string,
    namedTypes: Record<string, RpcTypeDoc>,
    issues: RpcValidationIssue[],
    mode: FieldMode,
): void {
    if (!fields) return
    for (const field of fields) {
        const value = data[field.name]
        if (value === undefined) continue
        validateValue(field.type, value, joinPath(path, field.name), namedTypes, issues, mode, field.name)
    }
}

/**
 * Валидирует документированные поля первой записи коллекции.
 *
 * @param fields описания полей.
 * @param set коллекция.
 * @param path путь.
 * @param namedTypes именованные типы.
 * @param issues накопитель.
 * @param mode режим.
 */
function validateRecordSetFields(
    fields: RpcFieldDoc[] | undefined,
    set: RecordSet,
    path: string,
    namedTypes: Record<string, RpcTypeDoc>,
    issues: RpcValidationIssue[],
    mode: FieldMode,
): void {
    if (!fields) return
    const first = set.getItems()[0]
    if (first && isPlainObject(first)) {
        validateRecordFields(fields, first as Record<string, unknown>, `${path}[0]`, namedTypes, issues, mode)
    }
}
