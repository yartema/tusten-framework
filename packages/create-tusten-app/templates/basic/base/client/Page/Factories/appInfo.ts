import { Service, Slice } from '@tusten/core'
import type { FactoryImplementation } from '@tusten/core'
import type { AppInfo } from 'shared/app'

/** Слайс страницы: состояние приходит из SSR и живёт в реестре. */
export class AppInfoSlice extends Slice<AppInfo> {}

/**
 * Клиент JSON-RPC.
 *
 * На SSR `Service.call` идёт через ALS-executor напрямую в handler,
 * в браузере — `POST /service`. `cache` включает TTL-кэш: повторный
 * `App.Info` в течение 30 секунд не уходит на сервер.
 */
export const appService = new Service({ endpoint: 'App', cache: 30_000 })

/** Фабрика страницы: `loadData` вызывает метод `App.Info`. */
export const AppInfoLoader: FactoryImplementation<AppInfo> = {
    async loadData() {
        return appService.call<AppInfo>('Info')
    },
    slice: AppInfoSlice,
}
