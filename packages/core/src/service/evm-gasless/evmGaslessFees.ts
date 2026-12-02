import { isSameAssetId } from '../chainkit/multichainSwapService';
import type { EvmGaslessEstimate } from './evmGaslessRelayer';

export type EvmFeeMethodKind = 'battery' | 'token' | 'coin';

export interface EvmFeeMethod {
    kind: EvmFeeMethodKind;
    /** Relayer asset id; absent for the chain coin, which the relayer does not price. */
    relayerAssetId?: string;
    /** The wallet's own id of the paying asset, when it holds it. */
    walletAssetId?: string;
    symbol: string;
    decimals: number;
    image?: string;
    /** Fee in the smallest unit of the paying asset (charges for the battery). */
    fee: bigint;
    /** False when the relayer rules the method out whatever the balance says. */
    available: boolean;
    /** The wallet cannot cover the fee, plus the amount when both come out of the sent asset. */
    insufficient: boolean;
}

export type EvmFeeKey = 'battery' | 'external' | `token:${string}`;

/** The picker key of a method: one per battery, per coin and per fee token. */
export const evmFeeKey = (method: Pick<EvmFeeMethod, 'kind' | 'relayerAssetId'>): EvmFeeKey =>
    method.kind === 'battery'
        ? 'battery'
        : method.kind === 'coin'
        ? 'external'
        : `token:${method.relayerAssetId}`;

export interface HeldAsset {
    assetId: string;
    balance: bigint;
    symbol: string;
    decimals: number;
}

/**
 * The relayer's id of a BSC token spells it `erc20` where the wallet holds `bep20`: the held
 * asset is the one the ids name alike, not the one they spell alike.
 */
export const findHeldAsset = <T extends { assetId: string }>(
    held: T[],
    relayerAssetId: string
): T | undefined => held.find(asset => isSameAssetId(asset.assetId, relayerAssetId));

/**
 * Battery, then a fee in the asset being sent, then a fee in any other token; the methods that
 * cannot pay keep that order below the ones that can. The coin is listed by the caller, which
 * owns its chain-kit estimate.
 *
 * A token fee reads in the wallet's own symbol and decimals: it is offered only in a token the
 * wallet holds, and only when the relayer counts that token in the same decimals.
 */
export const buildTokenAndBatteryMethods = (args: {
    estimates: EvmGaslessEstimate[];
    held: HeldAsset[];
    sentAssetId: string;
    sentAmount: bigint;
    batteryCharges: bigint | undefined;
}): EvmFeeMethod[] => {
    const methods = args.estimates.flatMap((estimate): EvmFeeMethod[] => {
        if (estimate.isBattery) {
            return [
                {
                    kind: 'battery',
                    relayerAssetId: estimate.assetId,
                    symbol: estimate.symbol,
                    decimals: 0,
                    fee: estimate.fee,
                    available: estimate.available,
                    insufficient:
                        args.batteryCharges !== undefined && args.batteryCharges < estimate.fee
                }
            ];
        }
        const held = findHeldAsset(args.held, estimate.assetId);
        if (!held || held.decimals !== estimate.decimals) return [];
        const sendsSameAsset = isSameAssetId(estimate.assetId, args.sentAssetId);
        const needed = sendsSameAsset ? estimate.fee + args.sentAmount : estimate.fee;
        return [
            {
                kind: 'token',
                relayerAssetId: estimate.assetId,
                walletAssetId: held.assetId,
                symbol: held.symbol,
                decimals: held.decimals,
                image: estimate.image,
                fee: estimate.fee,
                available: estimate.available,
                insufficient: held.balance < needed
            }
        ];
    });
    const rank = (m: EvmFeeMethod) =>
        m.kind === 'battery'
            ? 0
            : m.walletAssetId && isSameAssetId(m.walletAssetId, args.sentAssetId)
            ? 1
            : 2;
    return methods
        .map((m, i) => ({ m, i }))
        .sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i)
        .map(({ m }) => m);
};

export const canPay = (method: EvmFeeMethod): boolean => method.available && !method.insufficient;

/**
 * The amount a MAX send moves. The coin fee comes out of the balance the coin send drains; a fee
 * paid by Battery or in another token leaves a coin balance whole. A token fee paid in the sent
 * token comes out of that balance, and never takes it below zero.
 */
export const maxSendAmount = (args: {
    balance: bigint;
    isCoin: boolean;
    method: Pick<EvmFeeMethod, 'kind' | 'fee' | 'walletAssetId'>;
    sentAssetId: string;
    /** Amount chain-kit leaves of a MAX coin send once the coin fee is paid. */
    coinMaxAmount?: bigint;
}): bigint => {
    const { balance, method } = args;
    if (method.kind === 'coin') {
        return args.isCoin && args.coinMaxAmount !== undefined ? args.coinMaxAmount : balance;
    }
    if (
        method.kind === 'token' &&
        method.walletAssetId &&
        isSameAssetId(method.walletAssetId, args.sentAssetId)
    ) {
        return balance > method.fee ? balance - method.fee : 0n;
    }
    return balance;
};
