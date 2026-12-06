import { defineRoute } from '@tusten/core'

/**
 * Маршрут страницы About.
 */
export default defineRoute([
    {
        id: 'about',
        layout: 'layouts/Main',
        // Демонстрация алиаса: /o-nas открывает ту же страницу, канонический URL — /about.
        aliases: ['/o-nas'],
        navigation: { title: 'About', order: 10 },
        metaConfig: {
            title: 'About Page',
            // Демонстрация per-page <head>/документа: canonical и data-атрибут body.
            document: { body: { 'data-page': 'about' } },
            head: { links: [{ rel: 'canonical', href: '/about' }] },
        },
        middleware: [],
        contentConfig: {
            workspaceConfig: {
                template: 'AboutPage/view:View',
            },
            prefetchConfig: {
                configLoader: 'AboutPage/Factories/Root',
                configParams: {},
                dependencies: ['userInfo'],
            },
        },
    },
])
