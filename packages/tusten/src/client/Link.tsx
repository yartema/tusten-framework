import { createElement, useRef, type MouseEvent, type ReactNode } from 'react'
import { isRouteLinkActive, type ActiveMatch } from './navigation/active'
import { useRouter } from './hooks/useRouter'
import { useResourceContext } from './context/RootProvider'

/** Пропсы `<Link>`. */
export interface LinkProps {
    /** Целевой путь. */
    href: string
    /** Дочерние элементы. */
    children?: ReactNode
    /** Прогревать данные на hover / touch / focus. */
    prefetch?: boolean
    /** CSS-класс. */
    className?: string
    /** Атрибут `target`. Значения кроме `_self` отдают переход браузеру. */
    target?: string
    /** Атрибут `download`. Скачивание не перехватывается SPA-навигацией. */
    download?: string | boolean
    /** Атрибут `rel` (обычно вместе с `target="_blank"`). */
    rel?: string
    /**
     * Как считать ссылку активной (`data-active` / `aria-current`).
     *
     * `'exact'` — путь целиком (по умолчанию), `'prefix'` — путь и вложенные
     * разделы (`/admin` активен на `/admin/users`).
     */
    activeMatch?: ActiveMatch
}

/**
 * Допустим ли SPA-перехват для `href`.
 *
 * Только path-absolute внутренние URL: схемы (`mailto:`, `tel:`, `javascript:`),
 * протокол-относительные (`//host`) и hash-якоря должны обрабатываться браузером.
 *
 * @param href значение `href`.
 * @returns `true`, если переход можно выполнить через роутер.
 */
function isSpaHref(href: string): boolean {
    return href.startsWith('/') && !href.startsWith('//')
}

/**
 * Клиентская ссылка. Перехватывает клик, использует SPA-навигацию.
 *
 * Перехват не выполняется, когда пользователь явно просит браузер: средняя
 * кнопка, модификаторы (новая вкладка/окно/скачивание), `target`/`download`
 * и внешние или не-HTTP-ссылки. Prefetch срабатывает один раз на `href` —
 * по hover, touch и focus.
 *
 * @param props пропсы.
 * @returns `<a>` с перехватом клика.
 */
export function Link(props: LinkProps): ReactNode {
    const { href, children, prefetch, className, target, download, rel, activeMatch } = props
    const router = useRouter()
    const ctx = useResourceContext()

    const isActive = isRouteLinkActive(ctx.router.path, href, activeMatch, ctx.route)
    // Один прогрев на href: touchstart → mouseenter → focus дают одно событие,
    // повторные вызовы уже ничего не ускоряют (данные лежат в кэше Service).
    const prefetchedRef = useRef<string | null>(null)

    const warm = (): void => {
        if (!prefetch || prefetchedRef.current === href) return
        prefetchedRef.current = href
        void router.prefetch(href)
    }

    return createElement(
        'a',
        {
            href,
            className,
            target,
            download,
            rel,
            'data-active': isActive ? 'true' : undefined,
            'aria-current': isActive ? 'page' : undefined,
            onClick: (e: MouseEvent<HTMLAnchorElement>) => {
                if (e.defaultPrevented) return
                // Не левая кнопка: средняя/правая — браузерное поведение.
                if (e.button !== 0) return
                // Cmd/Ctrl/Shift/Alt — новая вкладка/окно/скачивание.
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                const linkTarget = e.currentTarget.getAttribute('target')
                if (linkTarget && linkTarget !== '_self') return
                if (e.currentTarget.hasAttribute('download')) return
                if (!isSpaHref(href)) return
                e.preventDefault()
                void router.push(href)
            },
            // React вешает touchstart пассивно на корень, так что preventDefault
            // здесь невозможен и не нужен — обработчик только греет кэш.
            onMouseEnter: warm,
            onTouchStart: warm,
            onFocus: warm,
        },
        children,
    )
}
