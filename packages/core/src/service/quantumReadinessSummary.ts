/**
 * Where a wallet stands with its reserve keys. `unknown`: the chain has not
 * answered, so the wallet is neither offered a backup nor called ready.
 */
export type QuantumWalletState = 'not-ready' | 'preparing' | 'ready' | 'unknown';

export interface QuantumReadinessSummary {
    status: 'not-ready' | 'partly' | 'preparing' | 'ready';
    ready: number;
    total: number;
}

/**
 * Where all the wallets stand together. `undefined` when there is nothing to
 * say: no wallets, or none to back up while some are still unknown.
 */
export const summarizeQuantumWallets = (
    states: QuantumWalletState[]
): QuantumReadinessSummary | undefined => {
    const total = states.length;
    const ready = states.filter(state => state === 'ready').length;
    if (total === 0) return undefined;
    if (states.includes('preparing')) return { status: 'preparing', ready, total };
    if (ready === total) return { status: 'ready', ready, total };
    if (!states.includes('not-ready')) return undefined;
    return { status: ready > 0 ? 'partly' : 'not-ready', ready, total };
};

export type QuantumBackupOutcome = 'pending' | 'done' | 'partial' | 'failed';

/** How a backup of several wallets ended; `pending` until all of them are known and settled. */
export const quantumBackupOutcome = (states: QuantumWalletState[]): QuantumBackupOutcome => {
    if (states.length === 0 || states.some(state => state === 'preparing' || state === 'unknown')) {
        return 'pending';
    }
    const ready = states.filter(state => state === 'ready').length;
    if (ready === states.length) return 'done';
    return ready > 0 ? 'partial' : 'failed';
};
