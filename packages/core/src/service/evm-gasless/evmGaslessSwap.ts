import { loadChainkit, chainkit } from '../../chains/chainkitLoader';
import { chainKitChainOf, getChainKitMediator } from '../chainkit/chainKitClient';
import {
    MultichainSwapConfirmation,
    isEvmSwapNetwork,
    isFlexPayload,
    isTokenDepositSwapRoute,
    swapQuotePayloadInput,
    validateAndOrderMultichainSwapPayloads
} from '../chainkit/multichainSwapService';
import { CrossSwapPayloadKind } from '../../swapsApi';
import { EvmGaslessCall, buildEvmSwapCall, relayerChainIdOfAsset } from './evmGaslessCall';

/** The EVM calls of a prepared swap in the order they run: the approval, then the swap itself. */
export interface EvmSwapCalls {
    calls: EvmGaslessCall[];
    /** The swap's main leg. The fee is priced over `calls`, approval included. */
    main: EvmGaslessCall;
}

const networkOfAsset = (assetId: string): string => assetId.split('/')[0];

/**
 * Reads the route's payloads into calls of the sender's, the way chain-kit's own swap path reads
 * them. `undefined` for a route the relayer cannot carry as a batch of calls: a token deposit,
 * which is a transfer descriptor rather than calldata, or an asset off the EVM chains.
 */
export const evmSwapCalls = async (
    swap: MultichainSwapConfirmation,
    sender: string,
    now = Date.now()
): Promise<EvmSwapCalls | undefined> => {
    const { sourceAsset, prepared } = swap;
    const network = networkOfAsset(sourceAsset.chainId);
    const chainId = relayerChainIdOfAsset(sourceAsset.chainId);
    if (!chainId || !isEvmSwapNetwork(network)) return undefined;
    if (isTokenDepositSwapRoute(sourceAsset, prepared.payloads)) return undefined;
    // chain-kit rebuilds a flex leg from a token as a transfer of that token; the call built here
    // would carry the parsed amount as native value instead.
    const isToken = sourceAsset.assetId.split('/')[2] !== 'coin';
    if (
        isToken &&
        prepared.payloads.some(p => p.kind === CrossSwapPayloadKind.Main && isFlexPayload(p, swap))
    ) {
        return undefined;
    }

    await loadChainkit();
    await getChainKitMediator(network as never);
    const chain = chainKitChainOf(network as never);
    const kit = chainkit();
    const calls: EvmGaslessCall[] = [];
    let main: EvmGaslessCall | undefined;
    for (const payload of validateAndOrderMultichainSwapPayloads(swap, now)) {
        const quote = swapQuotePayloadInput(payload, prepared.aggregator, network as never);
        const parsed = kit.SwapPayload.Companion.fromQuote(
            kit.SwapProvider[quote.provider],
            kit.SwapPayloadType[quote.type],
            chain,
            quote.payload,
            quote.depositAddress,
            quote.spendAmount
        );
        const isApproval = payload.kind === CrossSwapPayloadKind.Approval;
        const call = buildEvmSwapCall({
            sender,
            chainId,
            to: parsed.to,
            value: isApproval ? 0n : parsed.amount,
            data: parsed.data || '0x'
        });
        if (!call) return undefined;
        calls.push(call);
        if (payload.kind === CrossSwapPayloadKind.Main) main = call;
    }
    return main ? { calls, main } : undefined;
};
