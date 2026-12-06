import { useState } from 'react'
import type { JSX, ReactNode } from 'react'
import { Link, useSlice } from '@tusten/core/client'
import type { RpcDescribeSlice, RpcMethodInfo, RpcObjectInfo, RpcParamInfo, RpcTypeInfo } from 'RpcPage/Factories/rpc'

/**
 * Страница со всеми RPC-методами бизнес-логики.
 *
 * Данные берутся из прикладного `System.Describe` (см.
 * `RpcPage/Factories/rpc`), поэтому список автоматически совпадает с
 * зарегистрированными объектами `server/*.meta.ts`.
 *
 * @returns JSX-элемент.
 */
export function View(): JSX.Element {
    const slice = useSlice<RpcDescribeSlice>('RpcDescribe')
    const data = slice?.state
    const objects = data?.objects ?? []

    const [search, setSearch] = useState('')
    const [showService, setShowService] = useState(false)

    const query = search.trim().toLowerCase()
    const filtered = objects
        .map((object) => ({
            object,
            methods: filterMethods(object, query, showService),
        }))
        .filter(({ object, methods }) => methods.length > 0 || (query === '' && matchesObject(object, query)))

    return (
        <div className="space-y-6">
            <section>
                <h1 className="text-4xl font-bold tracking-tight text-slate-900">RPC методы</h1>
                <p className="mt-2 max-w-3xl text-slate-600">
                    Все методы бизнес-логики, зарегистрированные в примере. Список собран через прикладной{' '}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-sm">System.Describe</code>:
                    комментарии, алиасы, service-методы, хуки, параметры, результат и <code>meta</code> берутся из{' '}
                    <code>defineObject</code>.
                </p>
            </section>

            <div className="grid gap-4 sm:grid-cols-3">
                <Metric label="Объектов" value={data?.objectCount ?? '…'} />
                <Metric label="Методов" value={data?.methodCount ?? '…'} />
                <Metric label="Источник" value="System.Describe" mono />
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Поиск по имени, alias или комментарию"
                    className="min-w-64 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
                <label className="flex items-center gap-2 text-sm text-slate-600">
                    <input
                        type="checkbox"
                        checked={showService}
                        onChange={(event) => setShowService(event.target.checked)}
                        className="size-4 accent-indigo-600"
                    />
                    Показывать service-методы
                </label>
            </div>

            {objects.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-white p-5 text-slate-500">
                    {data ? 'RPC-объекты не найдены.' : 'Загрузка…'}
                </p>
            ) : filtered.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-white p-5 text-slate-500">
                    Ничего не найдено по запросу «{search}».
                </p>
            ) : (
                filtered.map(({ object, methods }) => (
                    <ObjectSection key={object.name} object={object} methods={methods} />
                ))
            )}

            <div className="flex flex-wrap gap-3">
                <Link
                    href="/"
                    className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
                >
                    ← Home
                </Link>
            </div>
        </div>
    )
}

/**
 * Фильтрует методы объекта.
 *
 * @param object объект.
 * @param query поиск (lowercase).
 * @param showService показывать service-методы.
 * @returns методы.
 */
function filterMethods(object: RpcObjectInfo, query: string, showService: boolean): RpcMethodInfo[] {
    return object.methods.filter((method) => {
        if (method.isService && !showService) return false
        if (query === '') return true
        return matchesMethod(method, query) || matchesText(object, query)
    })
}

/**
 * Совпадение объекта с поиском.
 *
 * @param object объект.
 * @param query поиск.
 * @returns `true`, если совпало.
 */
function matchesObject(object: RpcObjectInfo, query: string): boolean {
    if (query === '') return true
    if (matchesText(object, query)) return true
    return object.methods.some((method) => matchesMethod(method, query))
}

/**
 * Совпадение метода с поиском.
 *
 * @param method метод.
 * @param query поиск.
 * @returns `true`, если совпало.
 */
function matchesMethod(method: RpcMethodInfo, query: string): boolean {
    return [method.name, method.aliasName ?? '', method.comment ?? ''].some((value) =>
        value.toLowerCase().includes(query),
    )
}

/**
 * Совпадение общих полей объекта.
 *
 * @param object объект.
 * @param query поиск.
 * @returns `true`, если совпало.
 */
function matchesText(object: RpcObjectInfo, query: string): boolean {
    return [object.name, object.aliasName ?? '', object.comment ?? ''].some((value) =>
        value.toLowerCase().includes(query),
    )
}

/** Пропсы `ObjectSection`. */
interface ObjectSectionProps {
    /** Объект. */
    object: RpcObjectInfo
    /** Отфильтрованные методы. */
    methods: RpcMethodInfo[]
}

/**
 * Секция объекта с методами.
 *
 * @param props пропсы.
 * @returns JSX-элемент.
 */
function ObjectSection(props: ObjectSectionProps): JSX.Element {
    const { object, methods } = props
    const metaKeys = Object.keys(object.meta ?? {})

    return (
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-5 py-4">
                <div>
                    <h2 className="font-mono text-lg font-semibold text-slate-900">{object.name}</h2>
                    {object.aliasName && (
                        <p className="mt-0.5 font-mono text-xs text-slate-500">alias: {object.aliasName}</p>
                    )}
                    <p className="mt-1 text-sm text-slate-600">{object.comment ?? 'Описание не задано'}</p>
                </div>
                <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-mono text-indigo-700">
                    {methods.length} {methods.length === 1 ? 'method' : 'methods'}
                </span>
            </header>

            {metaKeys.length > 0 && <MetaBlock meta={object.meta} />}

            <ul className="divide-y divide-slate-100 px-5">
                {methods.map((method) => (
                    <MethodRow key={method.name} method={method} />
                ))}
            </ul>
        </section>
    )
}

/** Пропсы `MethodRow`. */
interface MethodRowProps {
    /** Описание метода. */
    method: RpcMethodInfo
}

/**
 * Строка метода: заголовок + раскрывающиеся параметры/результат.
 *
 * @param props пропсы.
 * @returns JSX-элемент.
 */
function MethodRow(props: MethodRowProps): JSX.Element {
    const { method } = props
    const metaKeys = Object.keys(method.meta ?? {})
    const hasHooks = method.hooks.before || method.hooks.after
    const hookLabel = `hooks: ${[method.hooks.before ? 'before' : '', method.hooks.after ? 'after' : '']
        .filter(Boolean)
        .join(', ')}`

    return (
        <li className="py-4">
            <details open>
                <summary className="cursor-pointer list-none">
                    <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded bg-slate-900 px-2 py-0.5 font-mono text-sm text-emerald-300">
                            {method.name}
                        </code>
                        {method.isService && <Badge tone="amber">service</Badge>}
                        {hasHooks && <Badge tone="violet">{hookLabel}</Badge>}
                        {method.result && <Badge tone="blue">{typeLabel(method.result.type)}</Badge>}
                    </div>
                    <p className="mt-2 text-sm text-slate-600">{method.comment ?? 'Описание не задано'}</p>
                    {method.aliasName && (
                        <p className="mt-1 font-mono text-xs text-slate-400">alias: {method.aliasName}</p>
                    )}
                </summary>

                <div className="mt-3 space-y-3">
                    <ParamsTable params={method.params} />
                    <ResultBlock result={method.result} />
                    {metaKeys.length > 0 && (
                        <div>
                            <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">meta</h4>
                            <MetaBlock meta={method.meta} />
                        </div>
                    )}
                </div>
            </details>
        </li>
    )
}

/** Пропсы `ParamsTable`. */
interface ParamsTableProps {
    /** Параметры. */
    params: RpcParamInfo[]
}

/**
 * Таблица параметров.
 *
 * @param props пропсы.
 * @returns JSX-элемент.
 */
function ParamsTable(props: ParamsTableProps): JSX.Element {
    if (props.params.length === 0) {
        return <p className="text-xs text-slate-400">Параметров нет</p>
    }

    return (
        <div>
            <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Параметры</h4>
            <div className="overflow-x-auto rounded-md border border-slate-100">
                <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500">
                        <tr>
                            <th className="px-3 py-1.5 font-medium">Имя</th>
                            <th className="px-3 py-1.5 font-medium">Тип</th>
                            <th className="px-3 py-1.5 font-medium">Required</th>
                            <th className="px-3 py-1.5 font-medium">Default</th>
                            <th className="px-3 py-1.5 font-medium">Комментарий</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {props.params.map((param) => (
                            <tr key={param.name}>
                                <td className="px-3 py-1.5 font-mono text-slate-800">{param.name}</td>
                                <td className="px-3 py-1.5 font-mono text-slate-600">{typeLabel(param.type)}</td>
                                <td className="px-3 py-1.5 text-slate-600">
                                    {param.required === false ? 'no' : 'yes'}
                                </td>
                                <td className="px-3 py-1.5 font-mono text-slate-500">
                                    {param.default === undefined ? '—' : JSON.stringify(param.default)}
                                </td>
                                <td className="px-3 py-1.5 text-slate-600">{param.comment ?? '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

/** Пропсы `ResultBlock`. */
interface ResultBlockProps {
    /** Результат. */
    result: { comment?: string; type: RpcTypeInfo }
}

/**
 * Блок результата: дерево типов.
 *
 * @param props пропсы.
 * @returns JSX-элемент.
 */
function ResultBlock(props: ResultBlockProps): JSX.Element {
    return (
        <div>
            <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Результат</h4>
            <div className="rounded-md border border-slate-100 bg-slate-50 px-3 py-2">
                <TypeTree type={props.result.type} />
            </div>
            {props.result.comment && <p className="mt-1 text-xs text-slate-500">{props.result.comment}</p>}
        </div>
    )
}

/** Пропсы `TypeTree`. */
interface TypeTreeProps {
    /** Описание типа. */
    type: RpcTypeInfo
}

/**
 * Рекурсивное дерево типа.
 *
 * @param props пропсы.
 * @returns JSX-элемент.
 */
function TypeTree(props: TypeTreeProps): JSX.Element {
    const { type } = props
    const fields = typeFields(type)
    const items = type.kind === 'array' ? (type.items as RpcTypeInfo | undefined) : undefined

    if (fields.length === 0 && !items) {
        return <code className="font-mono text-xs text-slate-700">{typeLabel(type)}</code>
    }

    return (
        <div className="space-y-1">
            <code className="font-mono text-xs font-medium text-slate-800">{typeLabel(type)}</code>
            <ul className="ml-4 space-y-0.5 border-l border-slate-200 pl-3">
                {items && (
                    <li>
                        <span className="text-xs text-slate-400">items: </span>
                        <TypeTree type={items} />
                    </li>
                )}
                {fields.map((field) => (
                    <li key={field.name}>
                        <span className="font-mono text-xs text-slate-700">{field.name}</span>
                        <span className="text-xs text-slate-400">: </span>
                        <TypeTree type={field.type} />
                        {field.comment && <span className="ml-1 text-xs text-slate-400">— {field.comment}</span>}
                    </li>
                ))}
            </ul>
        </div>
    )
}

/**
 * Человекочитаемая метка типа.
 *
 * @param type описание.
 * @returns метка.
 */
function typeLabel(type: RpcTypeInfo): string {
    switch (type.kind) {
        case 'string':
        case 'uuid':
        case 'date':
        case 'datetime':
        case 'time':
        case 'json':
        case 'unknown':
            return type.kind
        case 'integer':
            return type.size ? `Int${String(type.size)}` : 'integer'
        case 'number':
        case 'boolean':
        case 'null':
        case 'query':
            return type.kind
        case 'literal':
            return JSON.stringify(type.value)
        case 'enum':
            return (type.values as Array<string | number> | undefined)?.join(' | ') ?? 'enum'
        case 'array':
            return `${typeLabel(type.items as RpcTypeInfo)}[]`
        case 'union':
            return (type.variants as RpcTypeInfo[] | undefined)?.map(typeLabel).join(' | ') ?? 'union'
        case 'ref':
            return `ref:${String(type.name)}`
        case 'object':
            return 'object'
        case 'record':
            return `Record<${typeof type.entity === 'string' ? type.entity : '…'}>`
        case 'recordset':
            return `RecordSet<${typeof type.entity === 'string' ? type.entity : '…'}>`
        default:
            return type.kind
    }
}

/**
 * Поля типа.
 *
 * @param type описание.
 * @returns поля.
 */
function typeFields(type: RpcTypeInfo): Array<{ name: string; comment?: string; type: RpcTypeInfo }> {
    const fields = type.fields
    return Array.isArray(fields) ? (fields as Array<{ name: string; comment?: string; type: RpcTypeInfo }>) : []
}

/** Пропсы `MetaBlock`. */
interface MetaBlockProps {
    /** Метаданные. */
    meta: Record<string, unknown>
}

/**
 * Generic-рендер `meta`.
 *
 * @param props пропсы.
 * @returns JSX-элемент.
 */
function MetaBlock(props: MetaBlockProps): JSX.Element {
    return (
        <pre className="m-5 overflow-x-auto rounded-md bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600">
            {JSON.stringify(props.meta, null, 2)}
        </pre>
    )
}

/** Пропсы `Metric`. */
interface MetricProps {
    /** Подпись. */
    label: string
    /** Значение. */
    value: ReactNode
    /** Показывать значение моноширинным. */
    mono?: boolean
}

/**
 * Карточка с числом/строкой.
 *
 * @param props пропсы.
 * @returns JSX-элемент.
 */
function Metric(props: MetricProps): JSX.Element {
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{props.label}</p>
            <p className={'mt-1 text-2xl font-semibold text-slate-900 ' + (props.mono ? 'font-mono text-lg' : '')}>
                {props.value}
            </p>
        </div>
    )
}

/** Пропсы `Badge`. */
interface BadgeProps {
    /** Цветовая схема. */
    tone: 'slate' | 'blue' | 'amber' | 'violet'
    /** Текст. */
    children: string
}

/** Готовые классы бейджей (Tailwind должен видеть полные строки). */
const BADGE_CLASSES: Record<BadgeProps['tone'], string> = {
    slate: 'bg-slate-100 text-slate-600',
    blue: 'bg-sky-50 text-sky-700',
    amber: 'bg-amber-50 text-amber-700',
    violet: 'bg-violet-50 text-violet-700',
}

/**
 * Маленький бейдж.
 *
 * @param props пропсы.
 * @returns JSX-элемент.
 */
function Badge(props: BadgeProps): JSX.Element {
    return (
        <span className={'rounded px-2 py-0.5 text-xs font-medium ' + BADGE_CLASSES[props.tone]}>{props.children}</span>
    )
}
