/**
 * Общий код клиента и сервера.
 *
 * Здесь живут типы и значения, которые нужны обеим сторонам. Импорт — от корня
 * стороны: `import { ... } from 'shared/users'` (резолвится через `paths` в
 * `client/tsconfig.json` и `server/tsconfig.json`).
 */

/** Пользователь: ответ `Users.List` / `Users.Read`. */
export interface User {
    id: number
    name: string
}

/** Данные текущего пользователя (демо Map/Date в devalue). */
export interface UserInfo extends User {
    /** Демонстрация Map (devalue). */
    permissions: Map<string, boolean>
    /** Демонстрация Date (devalue). */
    createdAt: Date
}

/** Лимит пользователей по умолчанию: общая константа, а не магия в двух местах. */
export const DEFAULT_USERS_LIMIT = 10

/**
 * Создаёт пользователя.
 *
 * @param id идентификатор.
 * @returns пользователь.
 */
export function makeUser(id: number): User {
    return { id, name: `user${id}` }
}
