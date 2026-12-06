/**
 * Общая база live-сущностей: подписка, версия, удаление.
 *
 * `Record` (и в следующих этапах `RecordSet`) наследуют `Base`: один и тот же
 * контракт нужен хукам `useRecord`/`useRecordSet` и forwarding'у коллекции.
 *
 * @module entity/base
 */

import type { RecordState } from './wire'

/**
 * Абстрактная live-сущность.
 *
 * Мутации обязаны вызывать `_notify()`: он увеличивает версию и уведомляет
 * подписчиков. Версия нужна `useSyncExternalStore`, чтобы отличить
 * «изменилось» от «тот же объект».
 *
 * @template TWire wire-представление сущности.
 */
export abstract class Base<TWire> {
    /** Версия: растёт на каждой нотификации. */
    protected _version: number = 0

    /** Подписчики. */
    protected _listeners: Set<() => void> = new Set()

    /** Флаг: сущность уничтожена. */
    protected _destroyed: boolean = false

    /**
     * Wire-представление (O(1)).
     *
     * @returns JSON-safe wire.
     */
    abstract toWire(): TWire

    /** Помечает сущность удалённой. */
    abstract delete(): void

    /** Снимает пометку удаления. */
    abstract undelete(): void

    /**
     * Удалена ли сущность.
     *
     * @returns `true` после `delete()` до `undelete()`/`acceptChanges()`.
     */
    abstract isDeleted(): boolean

    /**
     * Состояние сущности.
     *
     * @returns `RecordState`.
     */
    abstract getState(): RecordState

    /**
     * Есть ли несохранённые изменения.
     *
     * @returns `true`, если были мутации.
     */
    abstract isChanged(): boolean

    /** Фиксирует изменения (снимает флаги `f`/`n`). */
    abstract acceptChanges(): void

    /** Откатывает изменения к последнему `acceptChanges`. */
    abstract resetChanges(): void

    /**
     * Подписка на изменения.
     *
     * @param listener колбэк.
     * @returns функция отписки (no-op для уничтоженной сущности).
     */
    subscribe(listener: () => void): () => void {
        if (this._destroyed) return () => {}
        this._listeners.add(listener)
        return () => {
            this._listeners.delete(listener)
        }
    }

    /**
     * Текущая версия.
     *
     * @returns монотонно растущее число.
     */
    getVersion(): number {
        return this._version
    }

    /**
     * Уничтожена ли сущность.
     *
     * @returns `true` после `destroy()`.
     */
    isDestroyed(): boolean {
        return this._destroyed
    }

    /**
     * Освобождает подписчиков.
     *
     * После `destroy()` мутации не нотифицируют слушателей.
     */
    destroy(): void {
        if (this._destroyed) return
        this._destroyed = true
        this._listeners.clear()
    }

    /**
     * Уведомляет подписчиков и увеличивает версию.
     *
     * Итерация идёт по копии `Set`: слушатель может отписаться во время
     * нотификации (React это делает при размонтировании).
     */
    protected _notify(): void {
        if (this._destroyed) return
        this._version += 1
        for (const listener of [...this._listeners]) listener()
    }
}
