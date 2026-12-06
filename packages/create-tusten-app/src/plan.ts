import { devCommand, installCommand, scriptCommand } from './commands'
import type { ScaffoldOptions } from './options'
import { buildPackageJson, stringifyPackageJson } from './package-json'
import { readTemplateLayers, type PlannedFile } from './templates'

/** Содержимое `.prettierrc.json`. */
const PRETTIER_CONFIG = {
    semi: false,
    singleQuote: true,
    trailingComma: 'all',
    printWidth: 120,
    tabWidth: 4,
    useTabs: false,
    arrowParens: 'always',
    endOfLine: 'lf',
}

/**
 * Заменяет все вхождения плейсхолдера.
 *
 * @param content текст.
 * @param token плейсхолдер.
 * @param value значение.
 * @returns текст с заменой.
 */
function replaceAll(content: string, token: string, value: string): string {
    return content.split(token).join(value)
}

/**
 * Список инструментов для README.
 *
 * @param options опции.
 * @returns markdown-список.
 */
function toolsList(options: ScaffoldOptions): string {
    const tools = ['TypeScript (strict)']
    if (options.tailwind) tools.push('Tailwind CSS')
    if (options.eslint) tools.push('ESLint')
    if (options.prettier) tools.push('Prettier')
    return tools.map((tool) => `- ${tool}`).join('\n')
}

/**
 * Дополнительные пункты списка скриптов в README.
 *
 * @param options опции.
 * @returns markdown-строки.
 */
function extraScripts(options: ScaffoldOptions): string {
    const rows: string[] = []
    if (options.eslint) {
        rows.push('- `lint` — проверить код ESLint;')
        rows.push('- `lint:fix` — исправить автоисправимые ошибки ESLint;')
    }
    if (options.prettier) {
        rows.push('- `format` — отформатировать проект Prettier;')
        rows.push('- `format:check` — проверить форматирование без записи.')
    }
    return rows.join('\n')
}

/**
 * Команды проекта для `AGENTS.md`.
 *
 * @param options опции.
 * @returns строки для код-блока.
 */
function agentCommands(options: ScaffoldOptions): string {
    const pm = options.packageManager
    const lines = [
        `# установка зависимостей`,
        installCommand(pm),
        '',
        `# dev-сервер`,
        devCommand(pm),
        '',
        `# production`,
        scriptCommand(pm, 'build'),
        scriptCommand(pm, 'start'),
        '',
        `# проверки и диагностика`,
        scriptCommand(pm, 'typecheck'),
        scriptCommand(pm, 'inspect'),
    ]
    if (options.eslint) {
        lines.push(scriptCommand(pm, 'lint'), scriptCommand(pm, 'lint:fix'))
    }
    if (options.prettier) {
        lines.push(scriptCommand(pm, 'format'), scriptCommand(pm, 'format:check'))
    }
    return lines.join('\n')
}

/**
 * Список обязательных проверок для `AGENTS.md`.
 *
 * @param options опции.
 * @returns markdown-список.
 */
function qualityChecks(options: ScaffoldOptions): string {
    const pm = options.packageManager
    const lines = [`- \`${scriptCommand(pm, 'typecheck')}\` проходит без ошибок;`]
    if (options.eslint) lines.push(`- \`${scriptCommand(pm, 'lint')}\` проходит без предупреждений;`)
    if (options.prettier) lines.push(`- \`${scriptCommand(pm, 'format:check')}\` проходит.`)
    return lines.join('\n')
}

/**
 * Напоминание о проверках для `AGENTS.md`.
 *
 * @param options опции.
 * @returns markdown-абзац.
 */
function qualityNote(options: ScaffoldOptions): string {
    const pm = options.packageManager
    const checks: string[] = []
    if (options.eslint) checks.push(`\`${scriptCommand(pm, 'lint')}\``)
    if (options.prettier) checks.push(`\`${scriptCommand(pm, 'format:check')}\``)
    if (checks.length === 0) {
        return `Линтер и форматтер не подключены; минимум перед сдачей задачи — \`${scriptCommand(pm, 'typecheck')}\`.`
    }
    return `Перед сдачей задачи запускайте ${checks.join(' и ')}; типы проверяет \`${scriptCommand(pm, 'typecheck')}\`.`
}

/**
 * Секция README про инструкции для ИИ-агентов.
 *
 * @param options опции.
 * @returns markdown или пустая строка.
 */
function agentsNote(options: ScaffoldOptions): string {
    if (!options.agents) return ''
    return [
        '## Инструкции для ИИ-агентов',
        '',
        'В проекте лежит `AGENTS.md` — правила и рабочие процессы для Claude Code, Cursor, Codex,',
        'OpenCode, GitHub Copilot и других агентов: API фреймворка, границы client/server,',
        'JSON-RPC, слайсы, навигация, i18n и частые ошибки. `CLAUDE.md` — короткая точка входа,',
        'которая ссылается на `AGENTS.md`.',
    ].join('\n')
}

/**
 * Планирует все файлы проекта до записи на диск.
 *
 * Сначала считаем полный набор в памяти — так конфликты существующих файлов
 * проверяются до частичной записи и проект не остаётся «наполовину созданным».
 *
 * @param options разрешённые опции.
 * @returns файлы проекта.
 */
export async function planProject(options: ScaffoldOptions): Promise<PlannedFile[]> {
    const layers = ['base']
    if (options.agents) layers.push('agents')
    if (options.tailwind) layers.push('tailwind')
    if (options.eslint) layers.push(options.prettier ? 'eslint-prettier' : 'eslint')

    const files = await readTemplateLayers(layers)

    files.set('package.json', stringifyPackageJson(buildPackageJson(options)))

    const tailwindNote = options.tailwind
        ? 'Tailwind CSS уже подключён: `@tailwindcss/vite` в `vite.plugins` и `@import "tailwindcss"` в `client/styles/main.css`.'
        : 'Tailwind CSS не подключён. Чтобы добавить: установите `tailwindcss` и `@tailwindcss/vite`, подключите плагин в `vite.plugins` и `@import "tailwindcss"` в `client/styles/main.css`.'

    const readme = files.get('README.md')
    if (readme) {
        const replacements: ReadonlyArray<readonly [string, string]> = [
            ['{{PROJECT_NAME}}', options.packageName],
            ['{{INSTALL_COMMAND}}', installCommand(options.packageManager)],
            ['{{DEV_COMMAND}}', devCommand(options.packageManager)],
            ['{{TOOLS}}', toolsList(options)],
            ['{{EXTRA_SCRIPTS}}', extraScripts(options)],
            ['{{AGENTS_NOTE}}', agentsNote(options)],
            ['{{TAILWIND_NOTE}}', tailwindNote],
        ]
        const replaced = replacements.reduce((content, [token, value]) => replaceAll(content, token, value), readme)
        files.set('README.md', replaced)
    }

    const agentsGuide = files.get('AGENTS.md')
    if (agentsGuide) {
        const replacements: ReadonlyArray<readonly [string, string]> = [
            ['{{PROJECT_NAME}}', options.packageName],
            ['{{CORE_VERSION}}', options.coreSpec],
            ['{{TOOLS}}', toolsList(options)],
            ['{{COMMANDS}}', agentCommands(options)],
            ['{{QUALITY_NOTE}}', qualityNote(options)],
            ['{{QUALITY_CHECKS}}', qualityChecks(options)],
            ['{{DEV_COMMAND}}', devCommand(options.packageManager)],
            ['{{INSPECT_COMMAND}}', scriptCommand(options.packageManager, 'inspect')],
            ['{{TAILWIND_NOTE}}', tailwindNote],
        ]
        const replaced = replacements.reduce(
            (content, [token, value]) => replaceAll(content, token, value),
            agentsGuide,
        )
        files.set('AGENTS.md', replaced)
    }

    if (options.prettier) {
        files.set('.prettierrc.json', `${JSON.stringify(PRETTIER_CONFIG, null, 4)}\n`)
        files.set(
            '.prettierignore',
            'node_modules\ndist\npnpm-lock.yaml\npackage-lock.json\nyarn.lock\nbun.lock\nbun.lockb\n',
        )
    }

    return [...files.entries()]
        .map(([filePath, content]) => ({ path: filePath, content }))
        .sort((a, b) => a.path.localeCompare(b.path))
}
