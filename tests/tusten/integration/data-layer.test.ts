import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse as devalueParse } from 'devalue'
import { ListSlice } from '../../../packages/tusten/src/client/slices/ListSlice'
import {
    DataSet,
    Memory,
    Query,
    Record,
    RecordSet,
    defineFunction,
    defineRecord,
    isMemory,
    isRecord,
    isRecordSet,
    serializeValue,
} from '../../../packages/tusten/src/entity'
import { restoreFromPlain } from '../../../packages/tusten/src/entity/codec'
import { clearFunctionRegistry } from '../../../packages/tusten/src/entity/functions'
import { clearEntityRegistry } from '../../../packages/tusten/src/entity/registry'
import { stringifyState } from '../../../packages/tusten/src/server/serialize'
import type { SerializedState } from '../../../packages/tusten/src/server/serialize'
import type { WireRecordSet } from '../../../packages/tusten/src/entity/wire'

interface UserData {
    id: number
    name: string
}

class User extends Record<UserData> {
    static readonly entityName = 'IntegrationUser'

    protected readonly _keyProperty = 'id'
}

/**
 * @returns wire-коллекция пользователей.
 */
function usersWire(): WireRecordSet {
    return {
        _type: 'recordset',
        _record: 'IntegrationUser',
        d: [
            [1, 'John'],
            [2, 'Jane'],
        ],
        s: [
            { n: 'id', t: 'Число целое' },
            { n: 'name', t: 'Строка' },
        ],
        meta: { total: 2 },
    }
}

/**
 * @param state state слайса.
 * @returns state после `stringifyState` → `devalue.parse`.
 */
function devalueRoundtrip(state: unknown): unknown {
    const serialized: SerializedState = {
        version: 2,
        slices: {
            test: { modulePath: '/test', exportName: 'Test', state, scope: 'page' },
        },
    }
    const parsed = devalueParse(stringifyState(serialized)) as SerializedState
    return parsed.slices.test.state
}

describe('integration: data-слой + SSR state', () => {
    beforeEach(() => {
        clearEntityRegistry()
        clearFunctionRegistry()
        defineRecord(User)
    })

    afterEach(() => {
        clearEntityRegistry()
        clearFunctionRegistry()
    })

    it('ListSlice: hydrate → getPlain → devalue → hydrateFromState', () => {
        const serverSlice = new ListSlice<UserData>()
        serverSlice.hydrate(new DataSet({ rawData: usersWire(), isWire: true }))

        // В HTML едет wire, а не live-RecordSet.
        const plain = serverSlice.getPlain()
        expect(plain).toMatchObject({ _type: 'recordset', _record: 'IntegrationUser' })

        const parsed = devalueRoundtrip(plain)

        const clientSlice = new ListSlice<UserData>()
        clientSlice.hydrateFromState(parsed)

        expect(isRecordSet(clientSlice.state)).toBe(true)
        expect(clientSlice.state.getItems()).toEqual([
            { id: 1, name: 'John' },
            { id: 2, name: 'Jane' },
        ])
        expect(clientSlice.state.at(0)).toBeInstanceOf(User)
    })

    it('функция и Memory в state восстанавливаются из маркеров', () => {
        const reload = (): void => {}
        defineFunction('Integration/reload', reload)

        const memory = new Memory<UserData>({
            record: User,
            keyProperty: 'id',
            data: [{ id: 1, name: 'John' }],
        })

        const plain = serializeValue({
            reload,
            memory,
            total: 1,
        })

        const parsed = devalueRoundtrip(plain) as { reload?: unknown; memory?: unknown }
        const restored = restoreFromPlain(parsed) as {
            reload: () => void
            memory: Memory<UserData>
            total: number
        }

        expect(restored.reload).toBe(reload)
        expect(isMemory(restored.memory)).toBe(true)
        expect(restored.memory.getData()).toHaveLength(1)
        expect(restored.memory.getData()[0]).toBeInstanceOf(User)
        expect(restored.total).toBe(1)
    })

    it('Query и RecordSet в state остаются wire/маркерами после devalue', () => {
        const query = new Query().eq('name', 'John').limit(5)
        const set = new RecordSet<UserData>({ record: User, rawData: [{ id: 1, name: 'John' }] })

        const plain = serializeValue({ query, set }) as {
            query: { _type: string }
            set: WireRecordSet
        }

        const parsed = devalueRoundtrip(plain) as {
            query: { _type: string }
            set: WireRecordSet
        }

        expect(parsed.query._type).toBe('query')
        expect(parsed.set._type).toBe('recordset')

        const restored = restoreFromPlain(parsed) as { query: Query; set: RecordSet<UserData> }
        expect(restored.query.getLimit()).toBe(5)
        expect(isRecord(restored.set.at(0))).toBe(true)
    })
})
