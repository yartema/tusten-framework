import { ListSlice, Query, Service } from '@tusten/core'
import type { FactoryImplementation, RecordSet } from '@tusten/core'
import { User } from 'User/Record/User'
import { DEFAULT_USERS_LIMIT } from 'shared/users'
import type { User as UserData } from 'shared/users'

/** Сервис для Users.List. */
export const usersService = new Service<UserData>({
    endpoint: 'Users',
    binding: { query: 'List' },
    record: User,
    keyProperty: 'id',
    cache: 30_000,
})

/**
 * Page-слайс списка пользователей.
 *
 * `ListSlice` берёт из `DataSet` live-`RecordSet`; `useRecordSet` ререндерит
 * компонент на мутации записей.
 */
export class UserListSlice extends ListSlice<UserData> {}

/**
 * Фабрика: `loadData` идёт в JSON-RPC `Users.List` через `Service`.
 */
export const UserListLoader: FactoryImplementation<RecordSet<UserData>> = {
    async loadData(args) {
        const limit = (args.limit as number | undefined) ?? DEFAULT_USERS_LIMIT
        return usersService.query(new Query().limit(limit))
    },
    slice: UserListSlice,
}
