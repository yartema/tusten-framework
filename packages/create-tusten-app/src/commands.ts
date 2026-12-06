import type { PackageManager } from './options'

/**
 * Команда установки зависимостей.
 *
 * @param pm пакетный менеджер.
 * @returns команда для копирования в README.
 */
export function installCommand(pm: PackageManager): string {
    switch (pm) {
        case 'npm':
            return 'npm install'
        case 'yarn':
            return 'yarn'
        case 'bun':
            return 'bun install'
        case 'pnpm':
        default:
            return 'pnpm install'
    }
}

/**
 * Команда запуска npm-скрипта выбранным пакетным менеджером.
 *
 * @param pm пакетный менеджер.
 * @param script имя скрипта из `package.json`.
 * @returns команда для README, AGENTS.md и подсказки после скаффолда.
 */
export function scriptCommand(pm: PackageManager, script: string): string {
    switch (pm) {
        case 'npm':
            return `npm run ${script}`
        case 'yarn':
            return `yarn ${script}`
        case 'bun':
            return `bun run ${script}`
        case 'pnpm':
        default:
            return `pnpm ${script}`
    }
}

/**
 * Команда запуска dev-сервера.
 *
 * @param pm пакетный менеджер.
 * @returns команда для README и подсказки после скаффолда.
 */
export function devCommand(pm: PackageManager): string {
    return scriptCommand(pm, 'dev')
}
