import { Memory, Slice, defineFunction } from '@tusten/core'
import type { FactoryImplementation } from '@tusten/core'
import { User } from 'User/Record/User'
import type { User as UserData } from 'shared/users'

/**
 * Перезагрузка списка (демо).
 *
 * Функция попадает в state, поэтому должна быть зарегистрирована через
 * `defineFunction`: на клиенте она восстанавливается из реестра, а не из
 * замыкания в HTML.
 */
export function reloadUserList(): void {
    console.log('[UserList] reload (noop in example)')
}

defineFunction('HomePage/reloadUserList', reloadUserList)

/**
 * Локальный источник без сервера: `Memory` реализует тот же `DataSource`,
 * что и `Service`, и переживает SSR через `_type: 'memory'`.
 */
const localUsers = new Memory<UserData>({
    record: User,
    keyProperty: 'id',
    data: [
        { id: 101, name: 'local-alice' },
        { id: 102, name: 'local-bob' },
    ],
})

/** Состояние вспомогательного слайса. */
export interface UserListToolsState {
    /** Зарегистрированная функция в state. */
    reload: () => void
    /** Локальный источник (демонстрация `Memory`). */
    local: Memory<UserData>
}

/** Слайс с функцией и `Memory` в state. */
export class UserListToolsSlice extends Slice<UserListToolsState> {}

/**
 * Фабрика вспомогательного слайса.
 *
 * `reload` уезжает в `__ROOT_STATE_STR__` как `{ _type: 'function' }`, а
 * `local` — как `{ _type: 'memory' }`.
 */
export const UserListToolsLoader: FactoryImplementation<UserListToolsState> = {
    async loadData() {
        return {
            reload: reloadUserList,
            local: localUsers,
        }
    },
    slice: UserListToolsSlice,
}
