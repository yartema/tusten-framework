// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { RootProvider } from '../../../../packages/tusten/src/client/context/RootProvider'
import { SliceRegistry } from '../../../../packages/tusten/src/client/slices/SliceRegistry'
import { Slice } from '../../../../packages/tusten/src/client/slices/Slice'
import { useRecord } from '../../../../packages/tusten/src/client/hooks/useRecord'
import { useRecordSet } from '../../../../packages/tusten/src/client/hooks/useRecordSet'
import { useSlice } from '../../../../packages/tusten/src/client/hooks/useSlice'
import { Record, RecordSet } from '../../../../packages/tusten/src/entity'
import type { TustenClientRouter } from '../../../../packages/tusten/src/types'

interface UserData {
    id: number
    name: string
}

class User extends Record<UserData> {
    protected readonly _keyProperty = 'id'
}

/**
 * Обёртка с провайдером.
 *
 * @param props.children дочерние.
 * @param props.registry реестр слайсов.
 * @returns JSX.
 */
function Wrapper(props: { children: ReactNode; registry: SliceRegistry }) {
    const router: TustenClientRouter = { path: '/', params: {}, query: {}, routeId: 'home' }
    return (
        <RootProvider sliceRegistry={props.registry} router={router}>
            {props.children}
        </RootProvider>
    )
}

describe('useRecord / useRecordSet', () => {
    let registry: SliceRegistry

    beforeEach(() => {
        registry = new SliceRegistry()
    })

    afterEach(() => {
        cleanup()
        registry.disposeAll()
    })

    it('useRecord ререндерит на record.set', () => {
        const record = new User({ rawData: { id: 1, name: 'John' } })
        const slice = new Slice<Record<UserData> | null>()
        slice.hydrate(record)
        registry.setPage('user', slice)

        let renders = 0

        /**
         * @returns JSX с именем записи.
         */
        function Test() {
            const item = useRecord<UserData>('user')
            renders += 1
            return <span data-testid="name">{item?.get('name') ?? '—'}</span>
        }

        const { getByTestId } = render(
            <Wrapper registry={registry}>
                <Test />
            </Wrapper>,
        )
        expect(getByTestId('name').textContent).toBe('John')
        const before = renders

        act(() => {
            record.set('name', 'Jane')
        })

        expect(getByTestId('name').textContent).toBe('Jane')
        expect(renders).toBeGreaterThan(before)
    })

    it('useRecordSet ререндерит на add', () => {
        const set = new RecordSet<UserData>({
            record: User,
            rawData: [{ id: 1, name: 'John' }],
        })
        const slice = new Slice<RecordSet<UserData>>()
        slice.hydrate(set)
        registry.setPage('users', slice)

        /**
         * @returns JSX со списком имён.
         */
        function Test() {
            const items = useRecordSet<UserData>('users')
            return (
                <span data-testid="items">
                    {items
                        ?.getItems()
                        .map((u) => u.name)
                        .join(',') ?? '—'}
                </span>
            )
        }

        const { getByTestId } = render(
            <Wrapper registry={registry}>
                <Test />
            </Wrapper>,
        )
        expect(getByTestId('items').textContent).toBe('John')

        act(() => {
            set.add({ id: 2, name: 'Jane' })
        })

        expect(getByTestId('items').textContent).toBe('John,Jane')
    })

    it('useRecordSet ререндерит на at(0).set (forwarding из RecordSet)', () => {
        const set = new RecordSet<UserData>({
            record: User,
            rawData: [{ id: 1, name: 'John' }],
        })
        const slice = new Slice<RecordSet<UserData>>()
        slice.hydrate(set)
        registry.setPage('users', slice)

        /**
         * @returns JSX со списком имён.
         */
        function Test() {
            const items = useRecordSet<UserData>('users')
            return (
                <span data-testid="items">
                    {items
                        ?.getItems()
                        .map((u) => u.name)
                        .join(',') ?? '—'}
                </span>
            )
        }

        const { getByTestId } = render(
            <Wrapper registry={registry}>
                <Test />
            </Wrapper>,
        )

        act(() => {
            set.at(0)?.set('name', 'Changed')
        })

        expect(getByTestId('items').textContent).toBe('Changed')
    })

    it('useSlice не ререндерит на record.set (by design)', () => {
        const record = new User({ rawData: { id: 1, name: 'John' } })
        const slice = new Slice<Record<UserData> | null>()
        slice.hydrate(record)
        registry.setPage('user', slice)

        let renders = 0

        /**
         * @returns JSX со state слайса.
         */
        function Test() {
            const current = useSlice<Slice<Record<UserData> | null>>('user')
            renders += 1
            return <span data-testid="v">{current?.state?.get('name') ?? '—'}</span>
        }

        const { getByTestId } = render(
            <Wrapper registry={registry}>
                <Test />
            </Wrapper>,
        )
        const before = renders

        act(() => {
            record.set('name', 'Jane')
        })

        // Значение в DOM прочитается при следующем рендере, но сам useSlice
        // не подписан на мутации записи.
        expect(renders).toBe(before)
        expect(getByTestId('v').textContent).toBe('John')
    })

    it('useRecord возвращает undefined, если state — не Record', () => {
        const slice = new Slice<unknown>()
        slice.hydrate({ other: true })
        registry.setPage('user', slice)

        /**
         * @returns JSX-маркер.
         */
        function Test() {
            const item = useRecord('user')
            return <span data-testid="v">{item ? 'record' : 'none'}</span>
        }

        const { getByTestId } = render(
            <Wrapper registry={registry}>
                <Test />
            </Wrapper>,
        )
        expect(getByTestId('v').textContent).toBe('none')
    })
})
