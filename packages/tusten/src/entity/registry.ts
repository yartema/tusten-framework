/**
 * Реестр классов записей по `entityName`.
 *
 * Нужен для `Record.fromWire`: wire хранит только `_entity`, а класс
 * восстанавливается из реестра. Прикладной код регистрирует классы через
 * `defineRecord`.
 *
 * @module entity/registry
 */

import { TustenError } from '../core/errors'
import type { AnyRecord } from './wire'
import type { RecordConstructor } from './record'

/** Зарегистрированные классы: `entityName → constructor`. */
const entityRegistry: Map<string, RecordConstructor> = new Map()

/** Восстановитель wire-значения по `_type`. */
export type WireTypeReviver = (value: AnyRecord) => unknown

/** Зарегистрированные reviver'ы: `_type → fromWire`. */
const wireTypeRegistry: Map<string, WireTypeReviver> = new Map()

/**
 * Регистрирует класс записи.
 *
 * Повторная регистрация того же имени перезаписывает запись (HMR); в dev
 * выводится предупреждение, если класс действительно другой.
 *
 * @param name имя сущности (`User`).
 * @param ctor конструктор записи.
 * @throws {TustenError} если имя пустое.
 */
export function registerEntityType(name: string, ctor: RecordConstructor): void {
    if (!name) throw new TustenError('registerEntityType: не задано имя сущности')

    const existing = entityRegistry.get(name)
    if (existing && (existing as unknown) !== (ctor as unknown) && process.env.NODE_ENV !== 'production') {
        console.warn(`[tusten] entity "${name}" перерегистрирован другим классом`)
    }
    entityRegistry.set(name, ctor)
}

/**
 * Находит класс записи по имени.
 *
 * @param name имя сущности.
 * @returns конструктор или `undefined`.
 */
export function getEntityType(name: string): RecordConstructor | undefined {
    return entityRegistry.get(name)
}

/**
 * Регистрирует восстановитель wire-значения.
 *
 * Кодек не импортирует конкретные классы (`Service` ↔ codec), поэтому
 * `Record`/`RecordSet`/`Query`/`Memory`/`Service` сами сообщают, как
 * восстановиться из `_type`-маркера.
 *
 * @param type маркер `_type` (`record`, `query`, `memory`, ...).
 * @param reviver функция восстановления.
 * @throws {TustenError} если тип пустой.
 */
export function registerWireType(type: string, reviver: WireTypeReviver): void {
    if (!type) throw new TustenError('registerWireType: не задан тип wire-значения')
    wireTypeRegistry.set(type, reviver)
}

/**
 * Находит восстановитель по `_type`.
 *
 * @param type маркер `_type`.
 * @returns reviver или `undefined`.
 */
export function getWireType(type: string): WireTypeReviver | undefined {
    return wireTypeRegistry.get(type)
}

/**
 * Очищает реестр классов записей (тесты и HMR-изоляция).
 *
 * Wire-типы (`Record`/`Query`/...) не трогаются: они регистрируются при
 * импорте модулей и нужны независимо от прикладных `defineRecord`.
 */
export function clearEntityRegistry(): void {
    entityRegistry.clear()
}

/**
 * Очищает только реестр wire-типов (тесты).
 */
export function clearWireTypes(): void {
    wireTypeRegistry.clear()
}
