import { defineObject } from '@tusten/core/server'
import { APP_STACK } from 'shared/app'
import type { AppInfo } from 'shared/app'

/**
 * JSON-RPC объект `App`.
 *
 * Метод `Info` вызывается через `Service` из `client/Page/Factories/appInfo.ts`:
 * на SSR — напрямую в handler (без HTTP), в браузере — `POST /service`.
 * Endpoint и включение RPC задаются в `tusten.config.ts` (`server.rpc`).
 * Общий тип и константа — в `shared/app.ts`.
 */
export default defineObject({
    name: 'App',
    comment: 'Приложение',
    methods: [
        {
            name: 'App.Info',
            comment: 'Название и стек приложения',
            result: {
                type: {
                    kind: 'object',
                    fields: [
                        { name: 'name', type: { kind: 'string' } },
                        { name: 'stack', type: { kind: 'array', items: { kind: 'string' } } },
                    ],
                },
            },
            handler: async (): Promise<AppInfo> => ({
                name: 'tusten',
                stack: APP_STACK,
            }),
        },
    ],
})
