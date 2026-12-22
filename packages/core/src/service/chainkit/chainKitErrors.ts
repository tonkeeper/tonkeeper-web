import { loadedChainkit } from '../../chains/chainkitLoader';

export type ChainKitFailure = { kind: 'insufficientFunds' } | { kind: 'rejected'; message: string };

/**
 * The chain-kit failures that carry a reason worth telling the user, as the
 * Android confirm screen reads them: a balance the chain found short, and a
 * node that rejected the transaction with its own message. `undefined` for
 * every other error, including errors that didn't come from chain-kit.
 */
export const chainKitFailureOf = (error: unknown): ChainKitFailure | undefined => {
    const kit = loadedChainkit();
    if (!kit) return undefined;

    // Fee, signing and broadcast paths wrap node failures in their own
    // `Unknown`; the bound guards against a cause chain that loops.
    let current: unknown = error;
    for (let depth = 0; depth < 8 && current instanceof Error; depth++) {
        if (
            current instanceof kit.NodeError.InsufficientFunds ||
            current instanceof kit.ChainError.InsufficientFunds ||
            current instanceof kit.ChainError.BitcoinInsufficientInputs ||
            current instanceof kit.SignError.InsufficientInputs
        ) {
            return { kind: 'insufficientFunds' };
        }
        if (current instanceof kit.NodeError.Rejected) {
            const message = current.message?.trim();
            return message ? { kind: 'rejected', message } : undefined;
        }
        if (current instanceof kit.NodeError.Unknown) {
            current = current.error;
        } else if (
            current instanceof kit.ChainError.Unknown ||
            current instanceof kit.SignError.Unknown ||
            current instanceof kit.TxError.Unknown
        ) {
            current = (current as { cause?: unknown }).cause;
        } else {
            return undefined;
        }
    }
    return undefined;
};

const TRANSACTION_SEEN = /nonce too low|already known|already imported/i;

/** The codes a TRON node refuses a transaction with. A duplicate is not among them: it is on its way. */
const TRON_REFUSAL =
    /^(SIGERROR|CONTRACT_VALIDATE_ERROR|CONTRACT_EXE_ERROR|BANDWITH_ERROR|TAPOS_ERROR|TOO_BIG_TRANSACTION_ERROR|TRANSACTION_EXPIRATION_ERROR|SERVER_BUSY|NO_CONNECTION|NOT_ENOUGH_EFFECTIVE_CONNECTION|BLOCK_UNSOLIDIFIED)\b/;

/**
 * Whether the transaction may be on chain after `error`, a failure of the broadcast call itself.
 * chain-kit reports a lost answer in a different shape on every chain, so all but a refusal it
 * states counts as sent.
 */
export const mayHaveReachedChain = (error: unknown): boolean => {
    const kit = loadedChainkit();
    if (!kit) return true;
    let current: unknown = error;
    for (let depth = 0; depth < 8 && current instanceof kit.NodeError.Unknown; depth++) {
        current = current.error;
    }
    if (current instanceof kit.NodeError.Rejected) {
        return TRANSACTION_SEEN.test(current.message ?? '');
    }
    if (current instanceof kit.NodeError.NetworkWrap) {
        const cause = current.value;
        return !(
            cause instanceof kit.ChainError.BitcoinMemPoolConflict ||
            TRON_REFUSAL.test(cause?.message ?? '')
        );
    }
    return !(
        current instanceof kit.NodeError.InsufficientFunds ||
        current instanceof kit.NodeError.NoAvailableNodes ||
        current instanceof kit.NodeError.Unauthorized
    );
};

export const isChainKitInsufficientFunds = (error: unknown): boolean =>
    chainKitFailureOf(error)?.kind === 'insufficientFunds';
