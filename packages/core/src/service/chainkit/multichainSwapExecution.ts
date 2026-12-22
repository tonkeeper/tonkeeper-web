import { Buffer } from 'buffer';
import type {
    Account,
    Chain,
    ChainMediator,
    CryptoWallet,
    Fee,
    OpPayload,
    Operation,
    Transaction
} from '@tonkeeper/chainkit';
import { chainkit, loadChainkit } from '../../chains/chainkitLoader';
import { unwrap } from '../../chains/result';
import { markBroadcastOutcomeUnknown } from '../../utils/broadcastOutcome';
import type { CrossSwapAsset, CrossSwapPrepared } from '../../swapsApi/SwapService';
import {
    ChainKitNetwork,
    chainKitChainOf,
    getChainKitMediator,
    getChainKitTransactionHelper
} from './chainKitClient';
import { mayHaveReachedChain } from './chainKitErrors';
import {
    checkPreparedSwap,
    isPreparedSwapExpired,
    MultichainSwapConfirmation,
    parseSwapOperation,
    swapHasApproval,
    validateSwapOperation
} from './multichainSwapOperation';
import { buildSwapAsset, isEvmSwapNetwork, swapNetworkOf } from './multichainSwapService';

export interface MultichainSwapEstimation {
    feeAmount: bigint;
    feeDecimals: number;
    feeSymbol: string;
    hasApproval: boolean;
    /**
     * False when chain-kit could not estimate at least one payload and the
     * chain's flat default fee stands in for it. The default is a ceiling,
     * not a quote — typically several times the real cost — so callers must
     * not present it as the fee; it is only good for telling a wallet that
     * can't cover any fee apart from a swap that can't be estimated.
     */
    estimated: boolean;
    /**
     * chain-kit's gas reserve found that the live balance can't cover the
     * main payload's amount plus the fees.
     */
    reserveInsufficient: boolean;
}

export interface MultichainSwapExecutionInput extends MultichainSwapConfirmation {
    sourceAddress: string;
    /** The amount is the MAX fill: an editable main payload may be trimmed to leave room for the fee. */
    isMax?: boolean;
}

export interface SwapChain {
    network: ChainKitNetwork;
    mediator: ChainMediator;
    chain: Chain;
}

export const openSwapChain = async (sourceAsset: CrossSwapAsset): Promise<SwapChain> => {
    await loadChainkit();
    const network = swapNetworkOf(sourceAsset.chainId);
    return {
        network,
        mediator: await getChainKitMediator(network),
        chain: chainKitChainOf(network)
    };
};

const isCoinAsset = (asset: CrossSwapAsset): boolean => asset.assetId.split('/')[2] === 'coin';

/**
 * The account of the sold asset, which the operation is validated against
 * and its main payload bound to. Without a wallet, `publicKeyHex` lets
 * chain-kit emulate a TON payload rather than fall back to a flat fee.
 */
export const ownerAccount = (
    asset: CrossSwapAsset,
    address: string,
    chain: Chain,
    keys: { wallet?: CryptoWallet; publicKeyHex?: string }
): Account => {
    const kit = chainkit();
    const chainAddress = kit.Address.Companion.force(address, chain);
    const chainAsset = buildSwapAsset(asset, chain);
    if (keys.wallet) {
        return kit.Account.Companion.owned(
            chainAddress,
            chainAsset,
            keys.wallet.getPublicKeyHex(chain),
            keys.wallet.getPublicKeySegWit(chain)
        );
    }
    return keys.publicKeyHex
        ? kit.Account.Companion.owned(chainAddress, chainAsset, keys.publicKeyHex, '')
        : kit.Account.Companion.watch(chainAddress, chainAsset);
};

/**
 * The account that signs and pays: the chain's coin account, as Android signs
 * a swap, but the token account for a Solana token, whose transfer goes from
 * the token account itself.
 */
export const signerAccount = (
    swap: MultichainSwapExecutionInput,
    { network, chain }: SwapChain,
    owner: Account,
    keys: { wallet?: CryptoWallet; publicKeyHex?: string }
): Account => {
    if (network === 'sol' || isCoinAsset(swap.sourceAsset)) return owner;
    const kit = chainkit();
    const coin = kit.Asset.Coin.Companion.of(chain);
    const address = owner.address;
    if (keys.wallet) {
        return kit.Account.Companion.owned(
            address,
            coin,
            keys.wallet.getPublicKeyHex(chain),
            keys.wallet.getPublicKeySegWit(chain)
        );
    }
    return keys.publicKeyHex
        ? kit.Account.Companion.owned(address, coin, keys.publicKeyHex, '')
        : kit.Account.Companion.watch(address, coin);
};

/**
 * Every check a prepared swap passes before anything of it is signed or
 * handed to a relayer: the route and its summary, then chain-kit's validation
 * of the operation against the spend the user confirmed.
 */
export const checkSwapBeforeSigning = async (
    swap: MultichainSwapExecutionInput,
    publicKeyHex?: string
): Promise<void> => {
    checkPreparedSwap(swap);
    const swapChain = await openSwapChain(swap.sourceAsset);
    const owner = ownerAccount(swap.sourceAsset, swap.sourceAddress, swapChain.chain, {
        publicKeyHex
    });
    await validateSwapOperation(swapChain.mediator, parseSwapOperation(swap.prepared), owner, swap);
};

/**
 * A chain without a default fee — Bitcoin has none — reports why the
 * estimate failed, as iOS does: chain-kit refuses a BTC fee for an amount
 * the UTXOs can't cover together with it, and that shortage is what the
 * user has to be told, not the missing default.
 */
export const resolveSwapFee = async (
    mediator: Pick<ChainMediator, 'fee'>,
    transaction: Transaction,
    supplied?: Fee
): Promise<{ fee: Fee; estimated: boolean }> => {
    if (supplied) return { fee: supplied, estimated: true };
    const calculated = await mediator.fee.calculateFee(transaction);
    if (calculated.isOk) return { fee: unwrap(calculated), estimated: true };
    const fallback = await mediator.fee.getDefaultFee(transaction);
    return { fee: unwrap(fallback.isOk ? fallback : calculated), estimated: false };
};

/** The SDK transaction a payload binds to, for the shapes chain-kit can express as one. */
const transactionOf = (payload: OpPayload, account: Account): Transaction | undefined => {
    try {
        return payload.transaction(account).transaction;
    } catch {
        return undefined;
    }
};

interface PricedPayload {
    payload: OpPayload;
    fee: Fee;
    estimated: boolean;
}

/**
 * Prices every payload: the backend's own fee when it states one, else
 * chain-kit's estimate. An EVM call after the first runs on the state the
 * first leaves — the allowance an approval grants — so simulated before it,
 * it reverts; both native apps price it at the chain's default fee.
 */
const pricePayloads = async (
    { network, mediator }: SwapChain,
    operation: Operation,
    signer: Account
): Promise<PricedPayload[]> => {
    const priced: PricedPayload[] = [];
    for (const [index, payload] of operation.payloads.entries()) {
        const calculated = await mediator.operation.calculateFee(payload, signer, null);
        if (calculated.isOk) {
            priced.push({ payload, fee: unwrap(calculated), estimated: true });
            continue;
        }
        const transaction = transactionOf(payload, signer);
        const fallback = transaction ? await mediator.fee.getDefaultFee(transaction) : undefined;
        if (!fallback?.isOk) unwrap(calculated);
        priced.push({
            payload,
            fee: unwrap(fallback!),
            estimated: index > 0 && isEvmSwapNetwork(network)
        });
    }
    return priced;
};

interface GasReserve {
    /** The amount chain-kit trimmed an editable main payload to, when it had to. */
    trimmedAmount?: bigint;
    insufficient: boolean;
}

/**
 * chain-kit's gas reserve on the main payload, the last one: its amount plus
 * every payload's fee must fit the live balance. Only a MAX fill whose main
 * payload the backend marks editable — a plain transfer to a deposit address
 * — may shrink to fit; any other amount is signed as prepared, so one that
 * doesn't fit is short. A payload chain-kit can't express as one transaction
 * is left to the caller's balance check.
 */
export const reserveMainGas = async (
    swap: MultichainSwapExecutionInput,
    { chain }: SwapChain,
    operation: Operation,
    owner: Account,
    feeAmount: bigint
): Promise<GasReserve> => {
    const index = operation.payloads.length - 1;
    const transaction = transactionOf(operation.payloads[index], owner);
    if (!transaction) return { insufficient: false };
    const shrink = !!swap.isMax && swap.prepared.operation.payloads[index].amount_editable === true;
    const kit = chainkit();
    const coin = kit.Asset.Coin.Companion.of(chain);
    const energy = kit.Account.Companion.watch(owner.address, coin);
    const helper = await getChainKitTransactionHelper();
    const reserve = unwrap(
        await helper.calculateGasReserve(
            transaction.account,
            energy,
            transaction.amount,
            // Reserved as MAX, chain-kit empties the account and moves the amount,
            // so an exact one would never fit however much the balance holds.
            shrink,
            new kit.Fee.Value(coin, feeAmount),
            shrink ? kit.GasReservePolicy.ShrinkToFit : kit.GasReservePolicy.DrainOrError
        )
    );
    return {
        trimmedAmount: reserve.isAmountAdjusted && shrink ? reserve.amount : undefined,
        insufficient: reserve.error != null || (reserve.isAmountAdjusted && !shrink)
    };
};

/** The prepared swap with its main payload's amount lowered to `amount`. */
const withMainAmount = (prepared: CrossSwapPrepared, amount: bigint): CrossSwapPrepared => {
    const payloads = prepared.operation.payloads.map((payload, index, all) =>
        index === all.length - 1
            ? { ...payload, meta: { ...payload.meta, value: amount.toString() } }
            : payload
    );
    return { ...prepared, operation: { ...prepared.operation, payloads } };
};

interface PlannedSwap {
    swap: MultichainSwapExecutionInput;
    payloads: PricedPayload[];
    feeAmount: bigint;
    reserveInsufficient: boolean;
}

/**
 * Checks, validates and prices the swap. A trimmed MAX fill is validated
 * again as trimmed, since that is what gets signed, and keeps the fees it
 * was priced at.
 */
const planSwap = async (
    input: MultichainSwapExecutionInput,
    swapChain: SwapChain,
    keys: { wallet?: CryptoWallet; publicKeyHex?: string }
): Promise<PlannedSwap & { signer: Account }> => {
    checkPreparedSwap(input);
    const owner = ownerAccount(input.sourceAsset, input.sourceAddress, swapChain.chain, keys);
    const signer = signerAccount(input, swapChain, owner, keys);
    const operation = parseSwapOperation(input.prepared);
    await validateSwapOperation(swapChain.mediator, operation, owner, input);

    const priced = await pricePayloads(swapChain, operation, signer);
    const feeAmount = priced.reduce((sum, p) => sum + p.fee.amount, 0n);
    const reserve = await reserveMainGas(input, swapChain, operation, owner, feeAmount);
    if (reserve.trimmedAmount === undefined) {
        return {
            swap: input,
            payloads: priced,
            feeAmount,
            reserveInsufficient: reserve.insufficient,
            signer
        };
    }
    const swap = { ...input, prepared: withMainAmount(input.prepared, reserve.trimmedAmount) };
    const trimmed = parseSwapOperation(swap.prepared);
    await validateSwapOperation(swapChain.mediator, trimmed, owner, swap);
    return {
        swap,
        payloads: trimmed.payloads.map((payload, index) => ({ ...priced[index], payload })),
        feeAmount,
        reserveInsufficient: reserve.insufficient,
        signer
    };
};

export const estimateMultichainSwap = async (
    input: MultichainSwapExecutionInput,
    publicKeyHex?: string
): Promise<MultichainSwapEstimation> => {
    const swapChain = await openSwapChain(input.sourceAsset);
    const { payloads, feeAmount, reserveInsufficient } = await planSwap(input, swapChain, {
        publicKeyHex
    });
    const feeAsset = payloads[0].fee.asset;
    return {
        feeAmount,
        feeDecimals: feeAsset.decimals,
        feeSymbol: feeAsset.symbol,
        hasApproval: swapHasApproval(input.prepared),
        estimated: payloads.every(p => p.estimated),
        reserveInsufficient
    };
};

/**
 * The transaction a signed payload carries, in the encoding the node's raw
 * send takes: chain-kit signs a TON payload into a base64 BOC and sends it as
 * hex, every other chain's as it is.
 */
const rawTransactionOf = (signed: string, payloadId: string, network: ChainKitNetwork): string => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(signed);
    } catch {
        throw new Error(`Payload ${payloadId} was not signed: chain-kit returned no JSON`);
    }
    const payload = parsed as { payload_id?: unknown; meta?: { data?: unknown } } | null;
    const data = payload?.meta?.data;
    if (payload?.payload_id !== payloadId || typeof data !== 'string' || !data) {
        throw new Error(`Payload ${payloadId} was not signed: unexpected signed payload`);
    }
    return network === 'ton' ? Buffer.from(data, 'base64').toString('hex') : data;
};

/**
 * A fee moves with the gas price between the estimate and the signature; one
 * past this much above the confirmed fee is a new price, not drift.
 */
export const SWAP_FEE_REPRICE_TOLERANCE_PERCENT = 50n;

/** The fee priced at signing is above what the confirmed one tolerates; `fee` holds the new price. Nothing was signed. */
export class SwapFeeRepricedError extends Error {
    override name = 'SwapFeeRepricedError';

    constructor(public readonly fee: bigint) {
        super('The fee rose above the one confirmed');
        Object.setPrototypeOf(this, SwapFeeRepricedError.prototype);
    }
}

export const isSwapFeeRepriced = (confirmedFee: bigint, fee: bigint): boolean =>
    fee > confirmedFee + (confirmedFee * SWAP_FEE_REPRICE_TOLERANCE_PERCENT) / 100n;

export const executeMultichainSwap = async (
    input: MultichainSwapExecutionInput & {
        mnemonic: string[];
        /** The fee the user confirmed, in the fee asset's smallest unit. */
        confirmedFee: bigint;
    }
): Promise<{ hashes: string[] }> => {
    const swapChain = await openSwapChain(input.sourceAsset);
    const { network, mediator } = swapChain;
    const wallet = chainkit().CryptoWallet.Companion.fromMnemonic(input.mnemonic.join(' '));
    const plan = await planSwap(input, swapChain, { wallet });
    if (plan.reserveInsufficient) {
        throw new Error('Balance does not cover the swap amount and its fee');
    }
    if (isSwapFeeRepriced(input.confirmedFee, plan.feeAmount)) {
        throw new SwapFeeRepricedError(plan.feeAmount);
    }
    if (isPreparedSwapExpired(plan.swap.prepared)) {
        throw new Error(`Swap route ${plan.swap.prepared.routeId} has expired`);
    }

    const hashes: string[] = [];
    let nonce = unwrap(await mediator.account.estimateNonce(plan.signer));
    for (const { payload, fee } of plan.payloads) {
        let broadcasting = false;
        try {
            const signed = unwrap(
                await mediator.operation.sign(payload, plan.signer, fee, nonce, wallet)
            );
            const raw = rawTransactionOf(signed, payload.id, network);
            broadcasting = true;
            hashes.push(unwrap(await mediator.transaction.sendRawTransaction(plan.signer, raw)));
        } catch (error) {
            // Part of the swap is out already, or this transaction may be.
            if (hashes.length > 0 || (broadcasting && mayHaveReachedChain(error))) {
                throw markBroadcastOutcomeUnknown(error);
            }
            throw error;
        }
        nonce += 1n;
    }
    return { hashes };
};
