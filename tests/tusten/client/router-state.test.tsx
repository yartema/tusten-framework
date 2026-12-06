// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { RootProvider } from '../../../packages/tusten/src/client/context/RootProvider'
import { SliceRegistry } from '../../../packages/tusten/src/client/slices/SliceRegistry'
import { useQueryState } from '../../../packages/tusten/src/client/hooks/useQueryState'
import { useHistoryState } from '../../../packages/tusten/src/client/hooks/useHistoryState'
import { useActiveLink } from '../../../packages/tusten/src/client/hooks/useActiveLink'
import { createHistoryState, getHistoryState } from '../../../packages/tusten/src/client/navigation/history'
import type { TustenClientRoute, TustenClientRouter } from '../../../packages/tusten/src/types'

/**
 * Обёртка с провайдером.
 *
 * @param props.children дочерние.
 * @param props.registry реестр слайсов.
 * @param props.router router.
 * @param props.route конфиг маршрута.
 * @returns JSX.
 */
function Wrapper(props: {
    children: ReactNode
    registry: SliceRegistry
    router?: Partial<TustenClientRouter>
    route?: TustenClientRoute | null
}) {
    const router: TustenClientRouter = {
        path: '/',
        params: {},
        query: {},
        routeId: 'home',
        ...props.router,
    }
    return (
        <RootProvider sliceRegistry={props.registry} router={router} route={props.route}>
            {props.children}
        </RootProvider>
    )
}

describe('router state hooks', () => {
    let registry: SliceRegistry
    let setQuery: ReturnType<typeof vi.fn>

    beforeEach(() => {
        registry = new SliceRegistry()
        setQuery = vi.fn(async () => undefined)
        ;(globalThis as { __rootNavigate?: unknown }).__rootNavigate = {
            push: vi.fn(async () => undefined),
            replace: vi.fn(async () => undefined),
            back: vi.fn(),
            prefetch: vi.fn(async () => undefined),
            setQuery,
            reload: vi.fn(async () => undefined),
        }
    })

    afterEach(() => {
        cleanup()
        delete (globalThis as { __rootNavigate?: unknown }).__rootNavigate
        vi.restoreAllMocks()
    })

    describe('useQueryState', () => {
        it('читает значение из nav.query', () => {
            const { result } = renderHook(() => useQueryState('tab', { defaultValue: 'all' }), {
                wrapper: ({ children }) => (
                    <Wrapper registry={registry} router={{ query: { tab: 'users' } }}>
                        {children}
                    </Wrapper>
                ),
            })
            expect(result.current[0]).toBe('users')
        })

        it('возвращает defaultValue, если параметра нет', () => {
            const { result } = renderHook(() => useQueryState('tab', { defaultValue: 'all' }), {
                wrapper: ({ children }) => <Wrapper registry={registry}>{children}</Wrapper>,
            })
            expect(result.current[0]).toBe('all')
        })

        it('пишет значение через nav.setQuery', () => {
            const { result } = renderHook(() => useQueryState('tab'), {
                wrapper: ({ children }) => <Wrapper registry={registry}>{children}</Wrapper>,
            })

            act(() => {
                result.current[1]('users')
            })

            expect(setQuery).toHaveBeenCalledWith({ tab: 'users' }, { history: 'push', reload: false })
        })

        it('удаляет параметр по undefined', () => {
            const { result } = renderHook(() => useQueryState('tab'), {
                wrapper: ({ children }) => (
                    <Wrapper registry={registry} router={{ query: { tab: 'users' } }}>
                        {children}
                    </Wrapper>
                ),
            })

            act(() => {
                result.current[1](undefined)
            })

            expect(setQuery).toHaveBeenCalledWith({ tab: undefined }, { history: 'push', reload: false })
        })

        it('прокидывает history и reload', () => {
            const { result } = renderHook(() => useQueryState('tab', { history: 'replace', reload: true }), {
                wrapper: ({ children }) => <Wrapper registry={registry}>{children}</Wrapper>,
            })

            act(() => {
                result.current[1]('users')
            })

            expect(setQuery).toHaveBeenCalledWith({ tab: 'users' }, { history: 'replace', reload: true })
        })
    })

    describe('useHistoryState', () => {
        it('читает tusten-состояние из history.state', () => {
            window.history.replaceState(createHistoryState({ key: 'k', idx: 3, routeId: 'home', path: '/' }), '', '/')

            const { result } = renderHook(() => useHistoryState(), {
                wrapper: ({ children }) => <Wrapper registry={registry}>{children}</Wrapper>,
            })

            expect(result.current).toEqual({ key: 'k', idx: 3, routeId: 'home', path: '/' })
        })

        it('возвращает null для чужого state', () => {
            window.history.replaceState({ other: true }, '', '/')

            const { result } = renderHook(() => useHistoryState(), {
                wrapper: ({ children }) => <Wrapper registry={registry}>{children}</Wrapper>,
            })

            expect(result.current).toBeNull()
            expect(getHistoryState()).toBeNull()
        })
    })

    describe('useActiveLink', () => {
        it('exact сравнивает путь целиком', () => {
            const { result } = renderHook(() => useActiveLink('/admin'), {
                wrapper: ({ children }) => (
                    <Wrapper registry={registry} router={{ path: '/admin/users' }}>
                        {children}
                    </Wrapper>
                ),
            })
            expect(result.current).toBe(false)
        })

        it('prefix подсвечивает вложенные пути', () => {
            const { result } = renderHook(() => useActiveLink('/admin', { match: 'prefix' }), {
                wrapper: ({ children }) => (
                    <Wrapper registry={registry} router={{ path: '/admin/users' }}>
                        {children}
                    </Wrapper>
                ),
            })
            expect(result.current).toBe(true)
        })

        it('корневая ссылка не активна на вложенных путях', () => {
            const { result } = renderHook(() => useActiveLink('/', { match: 'prefix' }), {
                wrapper: ({ children }) => (
                    <Wrapper registry={registry} router={{ path: '/about' }}>
                        {children}
                    </Wrapper>
                ),
            })
            expect(result.current).toBe(false)
        })

        it('каноническая ссылка активна на алиасе маршрута', () => {
            const route: TustenClientRoute = {
                id: 'about',
                path: '/about',
                aliases: ['/o-nas'],
                title: 'About',
                description: null,
                parentIds: [],
                meta: {},
                metaConfig: null,
                contentConfig: { workspaceConfig: { template: 'x:y' } },
                middleware: [],
                layoutChain: [],
            }

            const { result } = renderHook(() => useActiveLink('/about', { match: 'prefix' }), {
                wrapper: ({ children }) => (
                    <Wrapper registry={registry} router={{ path: '/o-nas', routeId: 'about' }} route={route}>
                        {children}
                    </Wrapper>
                ),
            })
            expect(result.current).toBe(true)
        })
    })
})
