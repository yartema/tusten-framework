import { Slice, Service } from '@tusten/core'
import type { FactoryImplementation } from '@tusten/core'
import type { UserInfo } from 'shared/users'

/** Сервис для Users.Read. */
const usersService = new Service({ endpoint: 'Users', cache: 30000 })

/** Слайс. */
export class UserInfoSlice extends Slice<UserInfo | null> {}

/**
 * Глобальный loader `userInfo`.
 *
 * Возвращает `Map` и `Date` — при SSR сериализуются `devalue`,
 * на клиенте восстанавливаются.
 */
export const UserInfoLoader: FactoryImplementation<UserInfo | null> = {
    async loadData() {
        try {
            const user = await usersService.call<{ id: number; name: string }>('Read', { id: 1 })
            return {
                id: user.id,
                name: user.name,
                permissions: new Map([
                    ['read', true],
                    ['write', false],
                ]),
                createdAt: new Date('2024-01-01T00:00:00Z'),
            }
        } catch {
            return null
        }
    },
    slice: UserInfoSlice,
}
