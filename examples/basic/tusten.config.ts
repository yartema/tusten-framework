import { defineConfig } from '@tusten/core'
import tailwindcss from '@tailwindcss/vite'

/**
 * Конфигурация примера.
 */
export default defineConfig({
    ssr: true,
    client: {
        root: {
            component: 'Page/Controller:Root',
            container: {
                tag: 'div',
                id: 'app',
                attributes: { class: 'theme-default', ['data-qa']: 'main-container' },
            },
        },
        css: ['styles/main.css'],
        // Дефолтный favicon для всех страниц; страница переопределяет в metaConfig.head.
        head: { favicon: '/favicon.svg' },
        // Responsive-варианты для <Image> (нужен sharp в приложении).
        images: { quality: 72 },
        components: {
            error: 'components/ErrorBoundary:ErrorBoundary',
            loading: 'components/Loading:Loading',
            notFound: 'components/NotFound:NotFound',
        },
    },
    server: {
        routes: 'server/api/routes.ts',
    },
    i18n: {
        defaultLocale: 'ru',
        locales: ['en', 'ru'],
    },
    vite: {
        plugins: [tailwindcss()],
        // Vite читает `baseUrl`/`paths` из ближайшего tsconfig (client/ или
        // server/), поэтому импорты вида `User/loaders/userInfo` и `shared/...`
        // работают и в dev, и в сборке.
        resolve: { tsconfigPaths: true },
    },
    middleware: [{ id: 'logger', handler: 'client/middleware/logger', side: 'both' }],
    fastify: {
        logger: false,
    },
})
