import { Record as EntityRecord, defineRecord } from '@tusten/core'
import type { User as UserData } from 'shared/users'

/**
 * Live-запись пользователя.
 *
 * `entityName` нужен, чтобы wire можно было восстановить на клиенте и на
 * сервере: класс регистрируется в реестре через `defineRecord`.
 */
export class User extends EntityRecord<UserData> {
    static readonly entityName = 'User'

    protected readonly _keyProperty = 'id'
}

defineRecord(User)
