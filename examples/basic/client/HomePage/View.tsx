import { useState, type JSX, type ReactNode } from 'react'
import { Button } from 'components/Button'
import {
    useRecordSet,
    useSlice,
    useStrictSlice,
    useNavigation,
    useQueryState,
    useHistoryState,
    Link,
    Image,
    usePageMeta,
    getLocale,
    setLocale,
    template,
} from '@tusten/core/client'
import type { UserListToolsSlice } from 'HomePage/Factories/userListTools'
import type { UserInfoSlice } from 'User/loaders/userInfo'
import type { User as UserData } from 'shared/users'
import { RecordSet, Service, href } from '@tusten/core'
import type { Record as EntityRecord } from '@tusten/core'
import { User as UserRecord } from 'User/Record/User'
import { usersService } from 'HomePage/Factories/usersList'
import rk from 'i18n!HomePage'

/**
 * Языки для переключателя. Клиент не видит `tusten.config.ts`, поэтому список дублируем:
 * он должен совпадать с `i18n.locales` в конфиге.
 */
const SWITCHER_LOCALES = ['ru', 'en'] as const

/**
 * Главная страница демо.
 *
 * Демонстрирует:
 *   - `useStrictSlice` — гарантированный слайс (`userInfo` в deps);
 *   - `useRecordSet` — live-список `UserList` (ListSlice + Service);
 *   - `useSlice` — вспомогательный слайс с `Memory` и функцией в state;
 *   - API-запрос через `fetch('/api/ping')`;
 *   - `useNavigation` + `<Link>` для навигации и перезагрузки данных.
 *
 * @returns JSX-элемент.
 */
export function View(): JSX.Element {
    const user = useStrictSlice<UserInfoSlice>('userInfo')
    const userState = user.state
    const currentLocale = getLocale()
    usePageMeta({
        meta: [{ name: 'description', content: 'Home page of tusten demo' }],
    })

    const list = useRecordSet<UserData>('UserList')
    const tools = useSlice<UserListToolsSlice>('UserListTools')

    const nav = useNavigation()
    const path = nav.pathname

    // URL как состояние UI: таб и модалка живут в query, back их закрывает.
    const [tab, setTab] = useQueryState('tab', { defaultValue: 'overview' })
    const [modalId, setModalId] = useQueryState('modal')
    const history = useHistoryState()
    const blogHref = href('blog', { slug: 'hello' })

    const [apiResult, setApiResult] = useState<string | null>(null)
    const [apiLoading, setApiLoading] = useState(false)
    const [wireResult, setWireResult] = useState<string | null>(null)
    const [wireLoading, setWireLoading] = useState(false)

    /**
     * Дёргает `/api/ping` и показывает результат.
     */
    const pingApi = async (): Promise<void> => {
        setApiLoading(true)
        setApiResult(null)
        try {
            const res = await fetch('/api/ping', {
                headers: { Accept: 'application/json' },
            })
            if (!res.ok) {
                setApiResult(`HTTP ${res.status}`)
                return
            }
            const data = (await res.json()) as { method: string; ok: boolean; time: number }
            setApiResult(`${data.method} ok=${data.ok} time=${data.time}`)
        } catch (err) {
            setApiResult(`error: ${(err as Error).message}`)
        } finally {
            setApiLoading(false)
        }
    }

    /**
     * Отправляет `Record` и `RecordSet` в JSON-RPC `Users.Save`.
     *
     * `Record.fromObject` и `RecordSet.fromArray` строят live-сущности из
     * обычных объектов; `Service.call` сериализует их в wire.
     */
    const sendWireDemo = async (): Promise<void> => {
        setWireLoading(true)
        setWireResult(null)
        try {
            const payload = {
                user: UserRecord.fromObject({ id: 9001, name: 'record-from-object' }),
                users: RecordSet.fromArray<UserData>(
                    [
                        { id: 9002, name: 'set-user-1' },
                        { id: 9003, name: 'set-user-2' },
                    ],
                    { record: UserRecord },
                ),
            }
            const result = await usersService.call<{
                user: EntityRecord<UserData>
                users: RecordSet<UserData>
            }>('Save', payload, { cache: 0 })
            setWireResult(
                `Record #${result.user.get('id')} ${result.user.get('name')} · RecordSet: ${result.users.getCount()}`,
            )
        } catch (err) {
            setWireResult(`error: ${(err as Error).message}`)
        } finally {
            setWireLoading(false)
        }
    }

    return (
        <div className="space-y-8">
            <section>
                <h1 className="text-4xl font-bold tracking-tight text-slate-900">tusten demo</h1>
                <p className="mt-2 text-slate-600">React 19 · Fastify · Vite · SSR + SPA · Tailwind</p>
                <Image
                    src="/images/demo-cover.png"
                    alt="tusten — responsive images"
                    width={1600}
                    height={900}
                    sizes="(min-width: 768px) 50vw, 100vw"
                    priority
                    className="mt-5 w-full max-w-3xl rounded-xl border border-slate-200 shadow-sm"
                />
            </section>

            <div className="grid gap-5 md:grid-cols-2">
                <Card title="userInfo" badge="useStrictSlice" badgeHint="global · Map + Date">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-lg">
                            👤
                        </div>
                        <div>
                            <p className="font-medium text-slate-900">
                                {template(rk('Привет, {name}!'), { name: userState?.name ?? 'anonymous' })}
                            </p>
                            <p className="text-sm text-slate-500">id: {userState?.id ?? '—'}</p>
                            {userState && (
                                <p className="mt-1 text-xs text-slate-500">
                                    Map (permissions): {userState.permissions instanceof Map ? '✓ Map' : '✗ not Map'} (
                                    {userState.permissions?.size ?? 0} items)
                                    <br />
                                    Date (createdAt): {userState.createdAt instanceof Date ? '✓ Date' : '✗ not Date'}
                                </p>
                            )}
                        </div>
                    </div>
                </Card>

                <Card title="UserList" badge="useRecordSet" badgeHint="page · ListSlice + Service">
                    {list ? (
                        <div className="flex flex-col gap-2">
                            <p className="text-sm text-slate-500">
                                {template(
                                    rk(
                                        '{n, plural, one {# пользователь} few {# пользователя} many {# пользователей} other {# пользователя}}',
                                    ),
                                    { n: list.getCount() },
                                )}
                                :
                            </p>
                            <div className="flex flex-row flex-wrap gap-2">
                                <button
                                    onClick={() => user?.setState({ name: 'Новое имя' })}
                                    className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:bg-slate-300"
                                >
                                    {`${rk('Изменить имя')} user`}
                                </button>
                                <button
                                    onClick={() => list.at(0)?.set('name', `edited-${Date.now()}`)}
                                    className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:bg-slate-300"
                                >
                                    {`${rk('Изменить')} record`}
                                </button>
                                <button
                                    onClick={() => tools?.state.reload()}
                                    className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                                >
                                    {`${rk('перезагрузить')}()`}
                                </button>
                            </div>
                            <div className="mt-3 flex flex-wrap gap-1">
                                {list
                                    .getItems()
                                    .slice(0, 10)
                                    .map((u) => (
                                        <span
                                            key={u.id}
                                            className="rounded bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-600"
                                        >
                                            #{u.id} {u.name}
                                        </span>
                                    ))}
                            </div>
                            <p className="mt-2 text-xs text-slate-500">
                                Memory (local): {tools?.state.local.getData().length ?? 0} записей
                            </p>
                        </div>
                    ) : (
                        <p className="text-slate-500">Loading…</p>
                    )}
                </Card>

                <Card title="API request" badge="fetch">
                    <button
                        onClick={pingApi}
                        disabled={apiLoading}
                        className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:bg-slate-300"
                    >
                        {apiLoading ? 'Pinging…' : 'Ping /api/ping'}
                    </button>
                    {apiResult && (
                        <code className="mt-3 block rounded-md bg-slate-900 px-3 py-2 font-mono text-xs text-emerald-300">
                            {apiResult}
                        </code>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2">
                        <button
                            onClick={() => {
                                usersService.invalidate()
                                setApiResult('cache invalidated')
                            }}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                            Invalidate Users cache
                        </button>
                        <button
                            onClick={() => {
                                Service.invalidateAll()
                                setApiResult('all cache invalidated')
                            }}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                            Invalidate ALL
                        </button>
                    </div>
                </Card>

                <Card title="JSON-RPC wire" badge="Record + RecordSet" badgeHint="Service.call · fromObject/fromArray">
                    <p className="text-sm text-slate-500">
                        Отправляет live-<code className="font-mono">Record</code> и{' '}
                        <code className="font-mono">RecordSet</code> в <code className="font-mono">Users.Save</code>.
                        Сервер получает их как live-сущности, ответ снова приходит wire'ом.
                    </p>
                    <button
                        onClick={() => void sendWireDemo()}
                        disabled={wireLoading}
                        className="mt-3 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:bg-slate-300"
                    >
                        {wireLoading ? 'Sending…' : 'Send Record + RecordSet'}
                    </button>
                    {wireResult && (
                        <code className="mt-3 block rounded-md bg-slate-900 px-3 py-2 font-mono text-xs text-emerald-300">
                            {wireResult}
                        </code>
                    )}
                </Card>

                <Card title="Router" badge="useNavigation">
                    <p className="text-sm text-slate-500">current path:</p>
                    <code className="mt-1 inline-block rounded bg-slate-100 px-2 py-0.5 font-mono text-sm text-slate-700">
                        {path}
                    </code>
                    <p className="mt-2 text-xs text-slate-500">
                        query: <code className="font-mono">{JSON.stringify(nav.query)}</code>
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                        history:{' '}
                        <code className="font-mono">{history ? `#${history.idx} ${history.key}` : 'null'}</code>
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <Link
                            href="/about"
                            className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
                        >
                            → About (Link)
                        </Link>
                        <button
                            onClick={() => void nav.push('/about')}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                            → About (push)
                        </button>
                        <Link
                            href={blogHref}
                            prefetch
                            className="rounded-md bg-slate-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
                        >
                            → {blogHref}
                        </Link>
                        <button
                            onClick={() => tools?.state.reload()}
                            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:bg-slate-300"
                        >
                            {`${rk('перезагрузить')}()`}
                        </button>
                        <button
                            onClick={() => void nav.reload()}
                            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:bg-slate-300"
                        >
                            {`${rk('nav.reload')}()`}
                        </button>
                        <button
                            onClick={() => void nav.reload({ remount: true })}
                            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:bg-slate-300"
                        >
                            {`${rk('nav.reload')}({ remount: true })`}
                        </button>
                    </div>
                </Card>

                <Card title="URL state" badge="useQueryState" badgeHint="query · back closes">
                    <div className="flex flex-wrap gap-2">
                        {['overview', 'users', 'posts'].map((value) => (
                            <button
                                key={value}
                                onClick={() => setTab(value)}
                                className={
                                    'rounded-md px-3 py-1.5 text-sm font-medium transition ' +
                                    (tab === value
                                        ? 'bg-indigo-600 text-white'
                                        : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50')
                                }
                            >
                                {value}
                            </button>
                        ))}
                        <button
                            onClick={() => setTab(undefined)}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                            tab = —
                        </button>
                    </div>
                    <p className="mt-3 text-sm text-slate-500">
                        tab: <code className="font-mono">{tab}</code>
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <button
                            onClick={() => setModalId('demo')}
                            className="rounded-md bg-slate-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
                        >
                            open modal
                        </button>
                        <button
                            onClick={() =>
                                void nav.setQuery({ from: 'home', stale: undefined }, { history: 'replace' })
                            }
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                            {`setQuery({ from: 'home' })`}
                        </button>
                    </div>
                    {modalId && (
                        <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
                            Modal <code className="font-mono">{modalId}</code> открыта по URL. Back или крестик её
                            закроет.
                            <button
                                onClick={() => setModalId(undefined)}
                                className="ml-3 rounded bg-indigo-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-indigo-700"
                            >
                                close
                            </button>
                        </div>
                    )}
                </Card>
                <Card title="i18n" badge="setLocale" badgeHint="cookie + reload">
                    <p className="text-sm text-slate-500">
                        {rk('Язык интерфейса')}: <code className="font-mono">{currentLocale ?? '—'}</code>
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {SWITCHER_LOCALES.map((l) => (
                            <button
                                key={l}
                                onClick={() => setLocale(l)}
                                disabled={l === currentLocale}
                                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:border-indigo-600 disabled:bg-indigo-600 disabled:text-white"
                            >
                                {l}
                            </button>
                        ))}
                    </div>
                </Card>
                <div>
                    <Button>{`${rk('Кнопка с локальным')} CSS`}</Button>
                </div>
            </div>
        </div>
    )
}

/** Пропсы карточки. */
interface CardProps {
    /** Заголовок. */
    title: string
    /** Бейдж (что используется). */
    badge?: string
    /** Подсказка под бейджем. */
    badgeHint?: string
    /** Содержимое. */
    children: ReactNode
}

/**
 * Карточка-демо.
 *
 * @param props пропсы.
 * @returns JSX-элемент.
 */
function Card(props: CardProps): JSX.Element {
    return (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-baseline justify-between gap-2">
                <h2 className="font-semibold text-slate-900">{props.title}</h2>
                {props.badge && (
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-mono text-indigo-700">
                        {props.badge}
                    </span>
                )}
            </div>
            {props.badgeHint && <p className="mb-3 text-xs text-slate-400">{props.badgeHint}</p>}
            {props.children}
        </section>
    )
}
