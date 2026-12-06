/**
 * Общий код клиента и сервера.
 *
 * Импорт — от корня стороны: `import type { AppInfo } from 'shared/app'`.
 * Здесь могут жить не только типы, но и константы/утилиты: `shared/*.ts`
 * резолвится и в Vite, и в jiti через `paths` в side-tsconfig.
 */

/** Ответ метода `App.Info`. */
export interface AppInfo {
    name: string
    stack: string[]
}

/** Стек приложения: одна константа для сервера и клиента. */
export const APP_STACK = ['React 19', 'Fastify 5', 'Vite', 'JSON-RPC 2.0']
