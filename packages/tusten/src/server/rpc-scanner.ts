import path from 'node:path'
import { promises as fs } from 'node:fs'
import { createJitiForFile } from '../utils/project-jiti'
import { TustenError } from '../core/errors'
import type { RpcObjectDefinition } from '../types'
import { normalizeRpcObject } from './rpc-schema'

/**
 * Рекурсивно собирает `*.meta.ts` / `*.meta.js` в каталоге.
 *
 * @param dir каталог.
 * @returns массив абсолютных путей.
 */
async function collectMetaFiles(dir: string): Promise<string[]> {
    let entries: import('node:fs').Dirent[]
    try {
        entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
        return []
    }

    const files: string[] = []
    for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
            files.push(...(await collectMetaFiles(full)))
        } else if (entry.isFile() && /\.meta\.(ts|js)$/.test(entry.name)) {
            files.push(full)
        }
    }
    return files
}

/**
 * Рекурсивно сканирует `serverDir/**\/*.meta.ts` и возвращает
 * определения объектов БЛ.
 *
 * Файл должен default-экспортировать `defineObject({...})`. Если файлов
 * нет — возвращает пустой массив.
 *
 * @param serverDir абсолютный путь до `serverDir`.
 * @param projectDir корень проекта (для `baseUrl`/`paths` из side-tsconfig); по умолчанию — родитель `serverDir`.
 * @returns массив определений.
 * @throws {TustenError} если структура файла невалидна.
 */
export async function scanRpcObjects(serverDir: string, projectDir?: string): Promise<RpcObjectDefinition[]> {
    const files = await collectMetaFiles(serverDir)
    if (files.length === 0) return []

    const projectRoot = projectDir ?? path.dirname(serverDir)
    const result: RpcObjectDefinition[] = []

    for (const abs of files) {
        // Конфиг — по фактическому пути meta-файла: сторона может быть вложена
        // в подкаталог со своим tsconfig.
        const jiti = createJitiForFile(projectRoot, abs, { jsx: true })
        const mod = (await jiti.import(abs)) as Record<string, unknown>
        const def = mod.default

        if (!def || typeof def !== 'object') {
            throw new TustenError(`RPC meta file "${abs}" must default-export defineObject({...})`)
        }

        const obj = def as RpcObjectDefinition
        if (typeof obj.name !== 'string') {
            throw new TustenError(`RPC meta file "${abs}": missing "name"`)
        }

        // Валидация имён/alias'ов, JSON-safe meta и зарегистрированных
        // прикладных типов — на этапе загрузки `*.meta.ts`.
        try {
            normalizeRpcObject(obj)
        } catch (err) {
            throw new TustenError(`RPC meta file "${abs}" (${obj.name}): ${(err as Error).message}`)
        }

        result.push(obj)
    }

    return result
}
