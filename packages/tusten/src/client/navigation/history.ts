/**
 * Служебное состояние записи history, которое кладёт client-entry.
 *
 * Хранится под ключом `tusten`, чтобы не конфликтовать с данными приложения.
 */
export interface TustenHistoryState {
    /** Уникальный ключ записи (стабилен при replace/popstate). */
    key: string
    /** Порядковый номер записи; растёт только на push. */
    idx: number
    /** id маршрута на момент записи. */
    routeId: string
    /** Полный путь (pathname + search + hash). */
    path: string
}

/** Ключ tusten-состояния внутри `window.history.state`. */
const HISTORY_NAMESPACE = 'tusten'

/**
 * Оборачивает состояние в объект для `history.pushState` / `replaceState`.
 *
 * @param state состояние записи.
 * @returns объект, который можно передать вторым аргументом history API.
 */
export function createHistoryState(state: TustenHistoryState): Record<string, TustenHistoryState> {
    return { [HISTORY_NAMESPACE]: state }
}

/**
 * Читает tusten-состояние из произвольного `history.state`.
 *
 * Возвращает `null`, если состояние отсутствует или имеет чужую/битую форму:
 * приложение может само писать в `history.state`, и падать из-за этого нельзя.
 *
 * @param value `window.history.state` (или `event.state`).
 * @returns состояние или `null`.
 */
export function readHistoryState(value: unknown): TustenHistoryState | null {
    if (!value || typeof value !== 'object') return null

    const raw = (value as Record<string, unknown>)[HISTORY_NAMESPACE]
    if (!raw || typeof raw !== 'object') return null

    const data = raw as Record<string, unknown>
    if (
        typeof data.key !== 'string' ||
        typeof data.idx !== 'number' ||
        !Number.isFinite(data.idx) ||
        typeof data.routeId !== 'string' ||
        typeof data.path !== 'string'
    ) {
        return null
    }

    return {
        key: data.key,
        idx: data.idx,
        routeId: data.routeId,
        path: data.path,
    }
}

/**
 * Возвращает tusten-состояние текущей записи history.
 *
 * Для кода вне React; в компонентах используйте `useHistoryState()`.
 *
 * @returns состояние или `null` на сервере / при отсутствии записи.
 */
export function getHistoryState(): TustenHistoryState | null {
    if (typeof window === 'undefined') return null
    return readHistoryState(window.history.state)
}
