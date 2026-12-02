import type { ChainKitNetwork } from '../chainkit/chainKitClient';
import type { EvmGaslessCall } from './evmGaslessCall';
import { EvmGaslessError, EvmGaslessRelayer } from './evmGaslessRelayer';
import { signRelayedOperation } from './evmGaslessSigning';

/** Signing takes a moment and the relayer checks the deadline when the signatures arrive. */
export const EMULATION_EXPIRY_LEAD_MS = 5_000;

export const isEmulationExpired = (expiresAt: Date, now = Date.now()): boolean =>
    expiresAt.getTime() - EMULATION_EXPIRY_LEAD_MS <= now;

/**
 * A token fee moves with the gas price and the token's rate between the estimate and the
 * emulation, so a re-quote up to this much above the confirmed fee is drift, not a new price (the
 * iOS rule). Battery charges are whole units: one more is a real one more.
 */
export const TOKEN_FEE_REQUOTE_TOLERANCE_PERCENT = 5n;

/** The highest emulated fee that still passes for the one the user confirmed. */
export const toleratedFee = (confirmedFee: bigint, feeKind: 'battery' | 'token'): bigint =>
    feeKind === 'token'
        ? confirmedFee + (confirmedFee * TOKEN_FEE_REQUOTE_TOLERANCE_PERCENT) / 100n
        : confirmedFee;

/**
 * Sends `calls` through the relayer with the fee in `assetId`. The emulation prices the fee for
 * real; one above what the confirmed fee tolerates is never signed: it comes back as a `repriced`
 * error that holds the new fee, for the user to confirm again. The operation the relayer returns
 * is checked against `calls` and the emulated fee before it is signed. The signed operation goes
 * to the relayer once: whatever it answers, a second send is not made.
 */
export const sendRelayedCalls = async (args: {
    relayer: EvmGaslessRelayer;
    calls: EvmGaslessCall[];
    assetId: string;
    feeKind: 'battery' | 'token';
    /** The fee the user confirmed, in the fee asset's smallest unit. */
    confirmedFee: bigint;
    network: ChainKitNetwork;
    mnemonic: string[];
}): Promise<{ hash?: string }> => {
    const { relayer, calls, assetId, confirmedFee } = args;
    const emulation = await relayer.emulate(calls, assetId);
    if (emulation.fee > toleratedFee(confirmedFee, args.feeKind)) {
        throw new EvmGaslessError(
            'repriced',
            'The fee rose above the one confirmed',
            undefined,
            false,
            emulation.fee
        );
    }
    if (isEmulationExpired(emulation.expiresAt)) {
        throw new EvmGaslessError('expired', 'The quote expired before it could be signed');
    }
    const signed = await signRelayedOperation({
        network: args.network,
        operation: emulation.operation,
        calls,
        feeKind: args.feeKind,
        confirmedFee: emulation.fee,
        feeAssetId: assetId,
        sender: calls[0].sender,
        mnemonic: args.mnemonic
    });
    if (isEmulationExpired(emulation.expiresAt)) {
        throw new EvmGaslessError('expired', 'The quote expired before it could be sent');
    }
    return { hash: await relayer.send(signed) };
};
