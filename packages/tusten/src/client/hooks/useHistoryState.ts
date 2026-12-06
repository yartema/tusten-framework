import { useEffect, useMemo, useState } from 'react'
import { readHistoryState, type TustenHistoryState } from '../navigation/history'
import { useNavigation } from './useNavigation'

/**
 * Реактивное tusten-состояние текущей записи history.
 *
 * Возвращает `{ key, idx, routeId, path }` или `null` (SSR, чужая запись).
 * Обновляется при навигации, `setQuery` и `popstate`, потому что перечитывает
 * `window.history.state` при изменении `pathname` / `query`.
 *
 * При SSR первый клиентский рендер тоже отдаёт `null`: сервер не знает
 * `idx`/`key` записи, и любое значение на клиенте дало бы hydration mismatch.
 * Реальное состояние появляется после mount (в чистом SPA — сразу).
 *
 * @returns состояние записи или `null`.
 */
export function useHistoryState(): TustenHistoryState | null {
    const nav = useNavigation()
    // В SSR-гидрации сервер отрендерил null — начинаем с null и обновляемся
    // после mount. В SPA window.history.state уже валиден на первом рендере.
    const [canRead, setCanRead] = useState(
        () => typeof window !== 'undefined' && (window as { __ROOT_SSR__?: boolean }).__ROOT_SSR__ !== true,
    )

    useEffect(() => {
        setCanRead(true)
    }, [])

    return useMemo(
        () => (canRead ? readHistoryState(typeof window !== 'undefined' ? window.history.state : null) : null),
        [canRead, nav.pathname, nav.query],
    )
}
