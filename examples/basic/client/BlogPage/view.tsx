import type { JSX } from 'react'
import { href } from '@tusten/core'
import { useSlice, useNavigation, Link } from '@tusten/core/client'
import type { PostSlice } from 'BlogPage/Factories/blogPost'

/**
 * Страница поста. Демонстрирует `useNavigation()` и `href(id, params)`.
 *
 * @returns JSX-элемент.
 */
export function View(): JSX.Element {
    const nav = useNavigation()
    const slice = useSlice<PostSlice>('BlogPost')
    const post = slice?.state
    const worldHref = href('blog', { slug: 'world' })

    return (
        <div className="space-y-4">
            <h1 className="text-4xl font-bold tracking-tight text-slate-900">{post?.title ?? 'Loading…'}</h1>
            <p className="text-slate-600">
                slug: <code className="rounded bg-slate-100 px-1.5 py-0.5">{nav.params.slug}</code>
                {' · '}
                path: <code className="rounded bg-slate-100 px-1.5 py-0.5">{nav.pathname}</code>
            </p>
            <p className="text-slate-700">{post?.body}</p>
            <div className="flex gap-2">
                <Link
                    href="/"
                    className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
                >
                    ← Home
                </Link>
                <Link
                    href={worldHref}
                    prefetch
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                    → {worldHref}
                </Link>
            </div>
        </div>
    )
}
