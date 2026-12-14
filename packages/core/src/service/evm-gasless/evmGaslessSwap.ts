import {
    MultichainSwapExecutionInput,
    checkSwapBeforeSigning
} from '../chainkit/multichainSwapExecution';
import { evmSwapCallFields } from '../chainkit/multichainSwapOperation';
import { isEvmSwapNetwork } from '../chainkit/multichainSwapService';
import { EvmGaslessCall, buildEvmSwapCall, relayerChainIdOfAsset } from './evmGaslessCall';

/** The EVM calls of a prepared swap in the order they run: the approval, then the swap itself. */
export interface EvmSwapCalls {
    calls: EvmGaslessCall[];
    /** The swap's main call. The fee is priced over `calls`, approval included. */
    main: EvmGaslessCall;
}

/**
 * The prepared operation as calls of the sender's, once it has passed every
 * check a swap passes before signing. `undefined` for a route the relayer
 * cannot carry as a batch of plain calls, or one off the EVM chains; a route
 * that fails the checks rejects.
 */
export const evmSwapCalls = async (
    swap: MultichainSwapExecutionInput
): Promise<EvmSwapCalls | undefined> => {
    const { sourceAsset, prepared, sourceAddress } = swap;
    const chainId = relayerChainIdOfAsset(sourceAsset.chainId);
    if (!chainId || !isEvmSwapNetwork(sourceAsset.chainId.split('/')[0])) return undefined;
    let fields;
    try {
        fields = evmSwapCallFields(prepared);
    } catch {
        return undefined;
    }
    const calls: EvmGaslessCall[] = [];
    for (const field of fields) {
        const call = buildEvmSwapCall({ sender: sourceAddress, chainId, ...field });
        if (!call) return undefined;
        calls.push(call);
    }
    await checkSwapBeforeSigning(swap);
    return { calls, main: calls[calls.length - 1] };
};
