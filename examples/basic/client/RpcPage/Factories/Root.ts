import type { FactoryMap } from '@tusten/core'

/**
 * `getConfig` для страницы RPC.
 *
 * @returns карта фабрик.
 */
export default function getConfig(): FactoryMap {
    return {
        RpcDescribe: {
            dataFactoryName: 'RpcPage/Factories/rpc:RpcDescribeLoader',
            dataFactoryArguments: {},
            dependencies: [],
        },
    }
}
