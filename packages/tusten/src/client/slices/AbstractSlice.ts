/**
 * Базовый реактивный store слайса.
 *
 * TState — тип состояния слайса.
 *
 * Жизненный цикл:
 *   1. Создаётся (например, Loader'ом) — `_state === undefined`.
 *   2. `hydrate(result)` — сервер: `_state = _initState(result)`.
 *      `hydrateFromState(plain)` — клиент: без `_initState`, из wire/маркеров.
 *   3. Подписчики через `subscribe`, чтение через `state`.
 *   4. `setState` — патч (мерж для объектов) + notify.
 *   5. `reset` — возврат к `_initialState`.
 *   6. `destroy()` — очистка подписчиков и состояния (при навигации).
 */

import { assertLiveState, restoreFromPlain, serializeValue } from '../../entity/codec'
import type { TustenError } from '../../core/errors'

/** Слушатель изменений. */
export type SliceListener = () => void

/**
 * Патч состояния.
 *
 * Для объектов — `Partial<TState>`: переданные ключи заменяются, остальные
 * сохраняются. Для примитивов/массивов/`Map`/`Date` и экземпляров классов —
 * полное значение (мержить их бессмысленно, а массив превратился бы в объект).
 */
export type SlicePatch<TState> = TState extends object ? Partial<TState> : TState

/** Функциональный апдейтер — как в React setState. */
export type SliceUpdater<TState> = (prev: TState) => SlicePatch<TState>

/**
 * Проверяет, что значение — «плоский» объект (литерал).
 *
 * @param value проверяемое значение.
 * @returns `true` для `{}` и `Object.create(null)`.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null) return false
    const proto = Object.getPrototypeOf(value)
    return proto === Object.prototype || proto === null
}

/**
 * Поверхностно мержит `patch` в `prev`.
 *
 * Мерж — только для plain-объектов: `{ ...prev, ...patch }`, вложенные
 * значения переиспользуются по ссылке. Для остальных типов (примитивы,
 * массивы, `Map`/`Set`/`Date`, экземпляры классов) `patch` заменяет значение.
 *
 * @param prev текущее состояние (`undefined` до первого hydrate/setState).
 * @param patch патч или новое значение.
 * @returns новое состояние (или `prev`, если патч ничего не изменил).
 */
function mergeState<TState>(prev: TState | undefined, patch: TState): TState {
    if (prev === undefined || !isPlainObject(prev) || !isPlainObject(patch)) return patch

    let changed = false
    const merged: Record<string, unknown> = { ...prev }
    for (const [key, value] of Object.entries(patch)) {
        if (!Object.is(merged[key], value)) changed = true
        merged[key] = value
    }

    // Ничего не поменялось — отдаём тот же объект, чтобы `Object.is` отсеял notify.
    return changed ? (merged as unknown as TState) : prev
}

export abstract class AbstractSlice<TState> {
    /** Текущее состояние. `undefined` до первого hydrate/setState. */
    protected _state: TState | undefined = undefined

    /** База для reset(): первое значение hydrate/setState. */
    protected _initialState: TState | undefined = undefined

    /** Флаг: hydrate уже вызывался. */
    protected _hydrated: boolean = false

    /** Флаг: слайс уничтожен (`setState`/`subscribe` больше не работают). */
    protected _destroyed: boolean = false

    /** Версия: растёт на каждой нотификации (для `useSyncExternalStore`). */
    protected _version: number = 0

    /** Подписчики. */
    protected listeners: Set<SliceListener> = new Set()

    /**
     * Преобразование результата `loadData` в state.
     *
     * Вызывается **только на сервере** (SSR/SPA-prefetch). На клиенте state
     * восстанавливается из `getPlain()` через `hydrateFromState`, поэтому
     * функции/источники/computed не пересоздаются.
     *
     * `config` — `dataFactoryArguments` фабрики (статические аргументы из
     * `getConfig`).
     *
     * @param result результат `loadData`.
     * @param config аргументы фабрики (`dataFactoryArguments`).
     * @returns состояние слайса.
     */
    protected abstract _initState(result: unknown, config?: unknown): TState

    /**
     * Начальное состояние, если `loadData`/state отсутствуют.
     *
     * Используется `ListSlice`/`ItemSlice` (пустой `RecordSet`/`null`) и
     * `hydrateFromState`, когда сериализованного state нет.
     *
     * @returns начальное состояние.
     */
    protected _getInitialState(): TState | undefined {
        return undefined
    }

    /**
     * Инициализация state результатом `loadData`.
     *
     * Вызывается Loader'ом один раз на экземпляр. Повторный вызов — ошибка.
     * `_initState` — последняя точка, где можно вернуть `DataSet`; в state
     * он не попадает (`assertLiveState` бросает `TustenError`).
     *
     * @param result результат `loadData`.
     * @param config аргументы фабрики (`dataFactoryArguments`).
     * @throws {Error} если hydrate/hydrateFromState уже вызывался.
     * @throws {TustenError} если `_initState` вернул `DataSet` или сырой wire.
     */
    hydrate(result: unknown, config?: unknown): void {
        this._assertNotHydrated()

        const initialized = this._initState(result, config)
        const state = initialized === undefined ? this._getInitialState() : initialized
        assertLiveState(state, 'hydrate')

        this._hydrated = true
        this._state = restoreFromPlain<TState>(state)
        if (this._initialState === undefined) {
            this._initialState = this._state
        }
        this.notify()
    }

    /**
     * Гидратация state на клиенте — **без** повторного `_initState`.
     *
     * В HTML приезжает `slice.getPlain()` (wire/`_type`-маркеры); здесь он
     * превращается в live-значения, а функции/`Service`/`Memory`
     * восстанавливаются из реестров, а не пересоздаются.
     *
     * @param plain сериализованный state слайса.
     * @param config аргументы фабрики (резерв; `_initState` не вызывается).
     * @throws {Error} если hydrate/hydrateFromState уже вызывался.
     * @throws {TustenError} если в state попал `DataSet`.
     */
    hydrateFromState(plain: unknown, config?: unknown): void {
        this._assertNotHydrated()
        void config

        const state = plain === undefined ? this._getInitialState() : restoreFromPlain<TState>(plain)
        assertLiveState(state, 'hydrateFromState')

        this._hydrated = true
        this._state = state
        if (this._initialState === undefined) {
            this._initialState = state
        }
        this.notify()
    }

    /**
     * Проверяет, что hydrate ещё не выполнялся.
     *
     * @throws {Error} если state уже инициализирован.
     */
    private _assertNotHydrated(): void {
        if (this._hydrated) {
            throw new Error('Slice: hydrate уже вызывался. Используй setState.')
        }
    }

    /**
     * Текущее состояние.
     *
     * Читается как обычное свойство — `slice.state`. До первого
     * hydrate/setState значение `undefined` (тип `TState` — та же
     * договорённость, что была у `getState()`).
     *
     * @returns состояние слайса.
     */
    get state(): TState {
        return this._state as TState
    }

    /**
     * @deprecated Используйте свойство `state` — `getState()` оставлен как
     * алиас.
     *
     * @returns состояние слайса.
     */
    getState(): TState {
        return this.state
    }

    /**
     * Snapshot для SSR/гидратации (=== state).
     *
     * @returns состояние слайса.
     */
    getServerSnapshot(): TState {
        return this.state
    }

    /**
     * Версия state: растёт на hydrate/setState/reset.
     *
     * @returns монотонно растущее число.
     */
    getVersion(): number {
        return this._version
    }

    /**
     * Plain-представление state для `__ROOT_STATE_STR__`.
     *
     * Live-`Record`/`RecordSet` становятся wire, `Query`/`Service`/`Memory`
     * и функции — `_type`-маркерами, `DataSet` — ошибка.
     *
     * @returns JSON-safe state (wire/маркеры).
     * @throws {TustenError} если в state попал `DataSet` или незарегистрированная функция.
     */
    getPlain(): unknown {
        return serializeValue(this._state, '$state')
    }

    /**
     * Обновляет state и уведомляет подписчиков.
     *
     * Для plain-объектов — **поверхностный мерж**: в состоянии заменяются
     * только переданные ключи, остальные (и новые) сохраняются. Для
     * примитивов, массивов, `Map`/`Date` и экземпляров классов — замена.
     *
     * Если итоговое значение `Object.is` равно предыдущему — нотификации нет.
     *
     * @param next патч, полное значение или функция-апдейтер.
     */
    setState(next: SlicePatch<TState> | SliceUpdater<TState>): void {
        // Слайс уничтожен (`disposePage`): запись в него = утечка и «тихий»
        // ре-рендер уже размонтированного дерева.
        if (this._destroyed) {
            if (process.env.NODE_ENV !== 'production') {
                console.warn('[tusten] setState on destroyed slice: ignored')
            }
            return
        }

        const prev = this._state
        const patch = typeof next === 'function' ? (next as SliceUpdater<TState>)(prev as TState) : next
        const value = mergeState(prev, patch as TState)

        if (Object.is(value, prev)) return

        this._state = value
        if (this._initialState === undefined) {
            this._initialState = value
        }
        this.notify()
    }

    /**
     * Подписка на изменения.
     *
     * @param listener колбэк.
     * @returns функция отписки (no-op для уничтоженного слайса).
     */
    subscribe(listener: SliceListener): () => void {
        // Подписка на уничтоженный слайс никогда не сработает и только
        // удержит замыкание — отдаём пустую отписку.
        if (this._destroyed) return () => {}

        this.listeners.add(listener)
        return () => {
            this.listeners.delete(listener)
        }
    }

    /** Сброс к состоянию первого hydrate/setState. */
    reset(): void {
        if (this._state === this._initialState) return
        this._state = this._initialState
        this.notify()
    }

    /**
     * Уничтожает слайс: снимает подписчиков и очищает состояние.
     *
     * Наследник может переопределить метод, чтобы освободить свои ресурсы
     * (таймеры, внешние подписки, `AbortController`), но **обязан** вызвать
     * `super.destroy()` — иначе останутся слушатели и state.
     *
     * После `destroy()`: `setState` — no-op (+ `console.warn` вне production),
     * `subscribe` возвращает пустую отписку.
     */
    destroy(): void {
        if (this._destroyed) return
        this._destroyed = true
        this.listeners.clear()
        this._state = undefined
        this._initialState = undefined
    }

    /**
     * Уничтожен ли слайс.
     *
     * @returns `true` после `destroy()`.
     */
    isDestroyed(): boolean {
        return this._destroyed
    }

    /**
     * @deprecated Используйте `destroy()` — `dispose()` оставлен как алиас
     * (теперь он тоже очищает state).
     */
    dispose(): void {
        this.destroy()
    }

    /** Оповещает подписчиков и увеличивает версию. */
    protected notify(): void {
        this._version += 1
        for (const l of this.listeners) l()
    }
}
