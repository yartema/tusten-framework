// server/blog/Blogs.meta.ts
import { defineObject } from '@tusten/core/server'

/**
 * Объект БЛ "Blogs" — meta для поста.
 */
export default defineObject({
    name: 'Blogs',
    comment: 'Блог',
    methods: [
        {
            name: 'Blogs.ReadMetaInfo',
            comment: 'Возвращает meta для поста',
            params: [
                {
                    name: 'url',
                    comment: 'Полный URL поста',
                    type: { kind: 'string' },
                },
            ],
            result: {
                type: {
                    kind: 'object',
                    fields: [
                        { name: 'title', type: { kind: 'string' } },
                        {
                            name: 'meta',
                            type: {
                                kind: 'array',
                                items: {
                                    kind: 'object',
                                    fields: [
                                        { name: 'name', type: { kind: 'string' } },
                                        { name: 'content', type: { kind: 'string' } },
                                        { name: 'attribute', required: false, type: { kind: 'string' } },
                                    ],
                                },
                            },
                        },
                        { name: 'microdata', type: { kind: 'json' } },
                    ],
                },
            },
            handler: async ({ url }: { url: string }) => {
                const slug = new URL(url, 'https://x').pathname.split('/').pop() ?? 'unknown'
                return {
                    title: `Post ${slug} — Blog`,
                    meta: [
                        { name: 'description', content: `Post ${slug}` },
                        { name: 'og:title', content: `Post ${slug}`, attribute: 'property' as const },
                    ],
                    microdata: {
                        '@context': 'https://schema.org',
                        '@type': 'BlogPosting',
                        headline: `Post ${slug}`,
                    },
                }
            },
        },
    ],
})
