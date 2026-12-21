import type { GaslessV2Payload } from '../../batteryApi';
import { chainkit } from '../../chains/chainkitLoader';
import { unwrap } from '../../chains/result';
import {
    MultichainSwapExecutionInput,
    checkSwapBeforeSigning,
    openSwapChain,
    ownerAccount,
    signerAccount
} from '../chainkit/multichainSwapExecution';
import { isPreparedSwapExpired, validateSwapOperation } from '../chainkit/multichainSwapOperation';
import { relayerChainIdOfAsset } from './evmGaslessCall';
import { EvmGaslessError, EvmGaslessRelayer } from './evmGaslessRelayer';
import { isEmulationExpired, toleratedFee } from './evmGaslessSendService';
import { SignedRelayedOperation, operationWireJson } from './evmGaslessSigning';
import {
    PrebuildNetwork,
    solanaCoinDepositOf,
    verifyPrebuildOperation
} from './relayedPrebuildVerify';

const RELAYER_CHAIN_IDS: Record<PrebuildNetwork, string> = {
    tron: 'tron/mainnet',
    sol: 'sol/mainnet'
};

/**
 * A relayed TRON transaction may set its fee limit up to this many times the coin fee the user
 * saw for the swap: room for the relayer's own estimate, far below a limit that drains the coin.
 */
const COIN_FEE_CAP_FACTOR = 2n;

/** The network of an asset id when the relayer carries its swaps as transactions it builds. */
export const prebuildNetworkOf = (assetId: string): PrebuildNetwork | undefined => {
    const network = assetId.split('/')[0];
    return network === 'tron' || network === 'sol' ? network : undefined;
};

/** A TRON or Solana swap as the relayer takes it: the route's own payloads. */
export interface PrebuildSwapRequest {
    swap: MultichainSwapExecutionInput;
    network: PrebuildNetwork;
    /** The relayer's spelling of the chain: `tron/mainnet`, `sol/mainnet`. */
    chainId: string;
    sender: string;
    payloads: GaslessV2Payload[];
}

/**
 * The prepared swap as payloads for the relayer, once it has passed every check a swap passes
 * before signing. `undefined` for a route the relayer cannot carry; a route that fails the
 * checks rejects.
 */
export const prebuildSwapRequest = async (
    swap: MultichainSwapExecutionInput
): Promise<PrebuildSwapRequest | undefined> => {
    const { sourceAsset, prepared, sourceAddress } = swap;
    const network = prebuildNetworkOf(sourceAsset.chainId);
    if (!network || relayerChainIdOfAsset(sourceAsset.chainId) !== RELAYER_CHAIN_IDS[network]) {
        return undefined;
    }
    const allowed = network === 'tron' ? ['main', 'prebuild'] : ['prebuild'];
    const payloads: GaslessV2Payload[] = prepared.operation.payloads.map(p => ({
        id: p.id,
        type: p.type,
        chainId: p.chain_id,
        version: p.version,
        meta: p.meta
    }));
    // A Solana route may ask for a deposit instead of a transaction of its own; the relayer
    // builds the transfer, and only a deposit of the coin can be checked against the route.
    const isSolanaCoinDeposit =
        network === 'sol' &&
        payloads.length === 1 &&
        sourceAsset.assetId.split('/')[2] === 'coin' &&
        !!solanaCoinDepositOf(payloads[0]);
    if (
        payloads.length === 0 ||
        payloads.some(p => p.chainId !== RELAYER_CHAIN_IDS[network]) ||
        (!isSolanaCoinDeposit && payloads.some(p => !allowed.includes(p.type)))
    ) {
        return undefined;
    }
    await checkSwapBeforeSigning(swap);
    return {
        swap,
        network,
        chainId: RELAYER_CHAIN_IDS[network],
        sender: sourceAddress,
        payloads
    };
};

/**
 * chain-kit hands a signed payload back as the relayer's `<type>/signed` document or as the bare
 * `{ payload_id, meta: { data } }` of a transaction; either goes to `/gasless/send` with the type
 * and chain of the payload that was signed.
 */
export const signedPrebuildPayloadOf = (
    text: string,
    payload: { id: string; type: string; chainId: string }
): SignedRelayedOperation['payloads'][number] => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new Error(`Payload ${payload.id} was not signed: chain-kit returned no JSON`);
    }
    const signed = parsed as { payload_id?: unknown; meta?: Record<string, unknown> } | null;
    if (
        !signed ||
        signed.payload_id !== payload.id ||
        !signed.meta ||
        typeof signed.meta !== 'object' ||
        typeof signed.meta.data !== 'string' ||
        !signed.meta.data
    ) {
        throw new Error(`Payload ${payload.id} was not signed: unexpected signed payload`);
    }
    return {
        type: `${payload.type}/signed`,
        chainId: payload.chainId,
        payloadId: payload.id,
        meta: signed.meta
    };
};

/**
 * Sends a TRON or Solana swap through the relayer with the fee in `assetId`. The swap is checked
 * again, then the relayer emulates it; an emulated fee above what the confirmed fee tolerates comes
 * back as a `repriced` error and nothing is signed. The relayer's operation must be the confirmed
 * swap before chain-kit signs any payload of it. The signed operation goes to the relayer once:
 * whatever it answers, a second send is not made.
 */
export const sendPrebuildSwap = async (args: {
    relayer: EvmGaslessRelayer;
    request: PrebuildSwapRequest;
    assetId: string;
    /** Only Battery: a fee in a token is not collected by these operations. */
    feeKind: 'battery';
    /** The fee the user confirmed, in the fee asset's smallest unit. */
    confirmedFee: bigint;
    /** The fee the same swap was priced at in the chain's coin, in its smallest unit. */
    coinFee?: bigint;
    mnemonic: string[];
}): Promise<{ hash?: string }> => {
    const { relayer, request, assetId } = args;
    await checkSwapBeforeSigning(request.swap);
    const emulation = await relayer.emulatePayloads({
        chainId: request.chainId,
        sender: request.sender,
        type: 'swap',
        payloads: request.payloads,
        assetId
    });
    if (emulation.fee > toleratedFee(args.confirmedFee, args.feeKind)) {
        throw new EvmGaslessError(
            'repriced',
            'The fee rose above the one confirmed',
            undefined,
            false,
            emulation.fee
        );
    }
    // The relayer answers in its own time: the route's quote is read again after it.
    if (isEmulationExpired(emulation.expiresAt) || isPreparedSwapExpired(request.swap.prepared)) {
        throw new EvmGaslessError('expired', 'The quote expired before it could be signed');
    }
    const { operation } = emulation;
    const { swap } = request;
    const sourceToken = swap.sourceAsset.assetId.split('/')[2];
    verifyPrebuildOperation({
        network: request.network,
        operation,
        payloads: request.payloads,
        sender: request.sender,
        sourceIsCoin: sourceToken === 'coin',
        sourceMint: sourceToken === 'coin' ? undefined : sourceToken,
        spendLimit: swap.spendLimit,
        tronFeeCap: args.coinFee === undefined ? undefined : args.coinFee * COIN_FEE_CAP_FACTOR
    });

    const swapChain = await openSwapChain(swap.sourceAsset);
    const kit = chainkit();
    const wallet = kit.CryptoWallet.Companion.fromMnemonic(args.mnemonic.join(' '));
    const owner = ownerAccount(swap.sourceAsset, request.sender, swapChain.chain, { wallet });
    if (
        owner.addressDisplay.toLowerCase() !==
        wallet.getAddress(swapChain.chain).display.toLowerCase()
    ) {
        throw new Error('The relayed operation is not the wallet’s to sign');
    }
    const signer = signerAccount(swap, swapChain, owner, { wallet });
    const parsed = kit.Operation.Companion.parseWith(operation.id, operationWireJson(operation));
    await validateSwapOperation(swapChain.mediator, parsed, owner, swap);
    const noFee = new kit.Fee.None(kit.Asset.Coin.Companion.of(swapChain.chain));
    const signedPayloads: SignedRelayedOperation['payloads'] = [];
    for (const payload of parsed.payloads) {
        const wire = operation.payloads.find(p => p.id === payload.id);
        if (!wire) throw new Error(`Payload ${payload.id} is not the relayer's`);
        const signed = unwrap(
            await swapChain.mediator.operation.sign(payload, signer, noFee, 0n, wallet)
        );
        signedPayloads.push(signedPrebuildPayloadOf(signed, wire));
    }
    if (isEmulationExpired(emulation.expiresAt) || isPreparedSwapExpired(swap.prepared)) {
        throw new EvmGaslessError('expired', 'The quote expired before it could be sent');
    }
    return { hash: await relayer.send({ id: operation.id, payloads: signedPayloads }) };
};
