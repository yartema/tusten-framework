import { defineRoute } from '@tusten/core'

/**
 * Маршрут страницы со списком RPC-методов.
 *
 * `parentId: 'home'` → URL `/rpc` (home — index, его id не добавляется).
 */
export default defineRoute([
    {
        id: 'rpc',
        parentId: 'home',
        layout: 'layouts/Main',
        navigation: { title: 'RPC', order: 40 },
        metaConfig: {
            title: 'RPC методы',
        },
        contentConfig: {
            workspaceConfig: {
                template: 'RpcPage/view:View',
            },
            prefetchConfig: {
                configLoader: 'RpcPage/Factories/Root',
                configParams: {},
                dependencies: ['userInfo'],
            },
        },
    },
])
