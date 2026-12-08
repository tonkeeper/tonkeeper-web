import { AppKey } from '../../../Keys';
import type { IStorage } from '../../../Storage';
import { perpsExclusive } from './perpsExclusive';
import { keepUnreadablePerpsJournal } from '../perpsWalletData';
import {
    PERPS_PENDING_PAYLOAD_KINDS,
    confirmedLegKey,
    limitPlacementKey
} from './perpsPendingModels';
import type {
    PerpsConfirmedAutoCloseLeg,
    PerpsLimitPlacement,
    PerpsPendingPayload,
    PerpsPendingSignedStep,
    PerpsPendingTradingAction
} from './perpsPendingModels';
import { PerpsTradingError } from './perpsTradingError';
import type { PerpsAutoClose, PerpsPendingOrderRef } from './perpsTradingModels';

interface Contents {
    readonly version: number;
    readonly pending: Record<string, PerpsPendingTradingAction>;
    readonly placements: Record<string, PerpsLimitPlacement>;
    /** Each TP/SL order this device signed and saw on the venue, by client order index and trigger price. */
    readonly confirmedAutoClose: Record<string, PerpsConfirmedAutoCloseLeg>;
}

const CURRENT_VERSION = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
const PENDING_RETENTION_MS = DAY_MS;
const SETTLEMENT_GRACE_MS = DAY_MS;
const CONFIRMED_LEG_RETENTION_MS = 35 * DAY_MS;

const empty = (): Contents => ({
    version: CURRENT_VERSION,
    pending: {},
    placements: {},
    confirmedAutoClose: {}
});

const BIGINT_TAG = '$bigint';

/** Storage holds JSON, which has no bigint: order indices and nonces go in as tagged strings. */
const encode = (contents: Contents): string =>
    JSON.stringify(contents, (_key, value) =>
        typeof value === 'bigint' ? { [BIGINT_TAG]: value.toString() } : value
    );

const isRecord = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

const invalid = (what: string): never => {
    throw new Error(`journal record: ${what}`);
};

/** Only the fields that are bigint by contract go through here; any other tagged value stays what it is. */
const toBigInt = (value: unknown): bigint => {
    if (typeof value === 'bigint') return value;
    if (isRecord(value)) {
        const tagged = value[BIGINT_TAG];
        if (typeof tagged === 'string' && /^\d{1,40}$/.test(tagged)) return BigInt(tagged);
    }
    return invalid('bigint field');
};

const bigIntList = (value: unknown): bigint[] =>
    Array.isArray(value) ? value.map(toBigInt) : invalid('bigint list');

const recordOf = (value: unknown, what: string): Record<string, unknown> =>
    isRecord(value) ? value : invalid(what);

const reviveStep = (value: unknown): PerpsPendingSignedStep => {
    const step = recordOf(value, 'signed step');
    return { ...step, nonce: toBigInt(step.nonce) } as unknown as PerpsPendingSignedStep;
};

const reviveRef = (value: unknown): PerpsPendingOrderRef => {
    const ref = recordOf(value, 'order ref');
    return {
        ...ref,
        clientOrderIndex: toBigInt(ref.clientOrderIndex)
    } as unknown as PerpsPendingOrderRef;
};

const reviveAutoCloseChange = (value: unknown): Record<string, unknown> => {
    const change = recordOf(value, 'auto-close change');
    return { ...change, restingOrderIndexes: bigIntList(change.restingOrderIndexes) };
};

const revivePayload = (value: unknown): PerpsPendingPayload => {
    const payload = recordOf(value, 'payload');
    if (!PERPS_PENDING_PAYLOAD_KINDS.some(kind => kind === payload.kind)) invalid('payload kind');
    switch (payload.kind) {
        case 'sizeChange':
            return {
                ...payload,
                ...(payload.autoClose === undefined
                    ? {}
                    : { autoClose: reviveAutoCloseChange(payload.autoClose) })
            } as unknown as PerpsPendingPayload;
        case 'autoCloseChange':
            return {
                ...payload,
                change: reviveAutoCloseChange(payload.change)
            } as unknown as PerpsPendingPayload;
        case 'limitOrderChange': {
            const change = recordOf(payload.change, 'limit order change');
            if (change.orderId !== undefined && typeof change.orderId !== 'string') {
                invalid('order id');
            }
            return {
                ...payload,
                change: { ...change, orderIndex: toBigInt(change.orderIndex) }
            } as unknown as PerpsPendingPayload;
        }
        case 'autoCloseRebase': {
            const rebase = recordOf(payload.rebase, 'rebase');
            return {
                ...payload,
                rebase: {
                    ...rebase,
                    parentClientOrderIndex: toBigInt(rebase.parentClientOrderIndex)
                }
            } as unknown as PerpsPendingPayload;
        }
        default:
            return payload as unknown as PerpsPendingPayload;
    }
};

const revivePending = (value: unknown): PerpsPendingTradingAction => {
    const pending = recordOf(value, 'pending operation');
    if (
        typeof pending.operationId !== 'string' ||
        typeof pending.createdAtMillis !== 'number' ||
        typeof pending.walletId !== 'string' ||
        typeof pending.marketId !== 'number' ||
        (pending.side !== 'long' && pending.side !== 'short') ||
        (pending.signedSteps !== undefined && !Array.isArray(pending.signedSteps)) ||
        (pending.orderRefs !== undefined && !Array.isArray(pending.orderRefs))
    ) {
        invalid('pending operation shape');
    }
    return {
        ...pending,
        payload: revivePayload(pending.payload),
        ...(pending.signedSteps === undefined
            ? {}
            : { signedSteps: (pending.signedSteps as unknown[]).map(reviveStep) }),
        ...(pending.orderRefs === undefined
            ? {}
            : { orderRefs: (pending.orderRefs as unknown[]).map(reviveRef) })
    } as unknown as PerpsPendingTradingAction;
};

const revivePlacement = (value: unknown): PerpsLimitPlacement => {
    const placement = recordOf(value, 'placement');
    if (
        typeof placement.marketId !== 'number' ||
        typeof placement.marginUsd !== 'number' ||
        typeof placement.leverage !== 'number' ||
        typeof placement.baseSize !== 'number' ||
        typeof placement.expiresAtMillis !== 'number'
    ) {
        invalid('placement shape');
    }
    return {
        ...placement,
        clientOrderIndex: toBigInt(placement.clientOrderIndex)
    } as unknown as PerpsLimitPlacement;
};

const reviveConfirmedLeg = (value: unknown): PerpsConfirmedAutoCloseLeg => {
    const leg = recordOf(value, 'confirmed leg');
    if (
        typeof leg.marketId !== 'number' ||
        (leg.kind !== 'takeProfit' && leg.kind !== 'stopLoss') ||
        typeof leg.triggerPrice !== 'number' ||
        typeof leg.confirmedAtMillis !== 'number'
    ) {
        invalid('confirmed leg shape');
    }
    const clientOrderIndex = toBigInt(leg.clientOrderIndex);
    if (clientOrderIndex <= 0n) invalid('confirmed leg index');
    return { ...leg, clientOrderIndex } as unknown as PerpsConfirmedAutoCloseLeg;
};

/** A record that does not read is left out alone; the rest of the journal stays. */
const readable = <T>(records: unknown, revive: (value: unknown) => T): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const [key, value] of Object.entries(isRecord(records) ? records : {})) {
        try {
            out[key] = revive(value);
        } catch {
            // dropped
        }
    }
    return out;
};

const sameRef = (a: PerpsPendingOrderRef, b: PerpsPendingOrderRef) =>
    a.role === b.role && a.clientOrderIndex === b.clientOrderIndex;

const missingPending = (operationId: string) =>
    new PerpsTradingError('protocolFailure', `no pending operation ${operationId} in the journal`);

/**
 * The operations of one wallet that were signed, or were about to be, and are
 * not settled yet. Each is written before its first signature, so a reload in
 * the middle of a trade finds what was sent and never places the order twice.
 * Every change is one read-modify-write that no other journal of the same
 * wallet can interleave with.
 */
export class PerpsPendingJournal {
    private readonly key: string;

    constructor(
        private readonly storage: IStorage,
        private readonly walletId: string,
        environment: string
    ) {
        this.key = `${AppKey.PERPS_PENDING_JOURNAL}_${walletId}_${environment}`;
    }

    savePendingIfAbsent(
        pending: PerpsPendingTradingAction
    ): Promise<{ pending: PerpsPendingTradingAction; inserted: boolean }> {
        return this.mutate<{ pending: PerpsPendingTradingAction; inserted: boolean }>(contents => {
            const existing = contents.pending[pending.operationId];
            if (existing) return { contents, value: { pending: existing, inserted: false } };
            return {
                contents: {
                    ...contents,
                    pending: { ...contents.pending, [pending.operationId]: pending }
                },
                value: { pending, inserted: true }
            };
        });
    }

    /** A step signed again under the same id replaces the earlier attempt. */
    appendSignedStep(args: {
        operationId: string;
        step: PerpsPendingSignedStep;
        refs: readonly PerpsPendingOrderRef[];
        followUps?: readonly PerpsPendingTradingAction[];
    }): Promise<void> {
        return this.mutate(contents => {
            const current = contents.pending[args.operationId];
            if (!current) throw missingPending(args.operationId);
            const steps = [...(current.signedSteps ?? [])];
            const index = steps.findIndex(step => step.stepId === args.step.stepId);
            if (index >= 0) steps[index] = args.step;
            else steps.push(args.step);
            const orderRefs = [...(current.orderRefs ?? [])];
            for (const ref of args.refs) {
                if (!orderRefs.some(known => sameRef(known, ref))) orderRefs.push(ref);
            }
            const pending = {
                ...contents.pending,
                [args.operationId]: { ...current, signedSteps: steps, orderRefs }
            };
            for (const followUp of args.followUps ?? []) {
                if (!pending[followUp.operationId]) pending[followUp.operationId] = followUp;
            }
            return { contents: { ...contents, pending }, value: undefined };
        });
    }

    /** The first target set stays: a later pass must not move an order already sent for it. */
    setRebaseTarget(operationId: string, price: number): Promise<void> {
        return this.mutate(contents => {
            const current = contents.pending[operationId];
            if (!current || current.payload.kind !== 'autoCloseRebase') {
                throw missingPending(operationId);
            }
            if (current.payload.rebase.targetPrice !== undefined) {
                return { contents, value: undefined };
            }
            const payload = {
                ...current.payload,
                rebase: { ...current.payload.rebase, targetPrice: price }
            };
            return {
                contents: {
                    ...contents,
                    pending: { ...contents.pending, [operationId]: { ...current, payload } }
                },
                value: undefined
            };
        });
    }

    async pending(operationId: string): Promise<PerpsPendingTradingAction | undefined> {
        return (await this.read()).pending[operationId];
    }

    async allPending(): Promise<PerpsPendingTradingAction[]> {
        return Object.values((await this.read()).pending);
    }

    /** An operation's corrections go with it, or start their settle window when it settles. */
    removePending(operationId: string, includingFollowUps = false): Promise<void> {
        const now = Date.now();
        return this.mutate(contents => {
            const pending: Record<string, PerpsPendingTradingAction> = {};
            for (const [id, action] of Object.entries(contents.pending)) {
                if (id === operationId) continue;
                const { payload } = action;
                if (
                    payload.kind !== 'autoCloseRebase' ||
                    payload.rebase.parentOperationId !== operationId
                ) {
                    pending[id] = action;
                } else if (!includingFollowUps) {
                    pending[id] =
                        payload.rebase.entrySettledAtMillis === undefined
                            ? {
                                  ...action,
                                  payload: {
                                      ...payload,
                                      rebase: { ...payload.rebase, entrySettledAtMillis: now }
                                  }
                              }
                            : action;
                }
            }
            return { contents: { ...contents, pending }, value: undefined };
        });
    }

    /** Records the TP/SL orders of `target` that `refs` placed; an order with no client index is left out. */
    confirmAutoClose(
        marketId: number,
        refs: readonly PerpsPendingOrderRef[],
        target: PerpsAutoClose | undefined
    ): Promise<void> {
        const legs = refs.flatMap(ref => {
            const trigger =
                ref.role === 'takeProfit'
                    ? target?.takeProfit
                    : ref.role === 'stopLoss'
                    ? target?.stopLoss
                    : undefined;
            return trigger && ref.clientOrderIndex > 0n
                ? [
                      {
                          marketId,
                          kind: ref.role as PerpsConfirmedAutoCloseLeg['kind'],
                          clientOrderIndex: ref.clientOrderIndex,
                          triggerPrice: trigger.triggerPrice,
                          confirmedAtMillis: Date.now()
                      }
                  ]
                : [];
        });
        if (legs.length === 0) return Promise.resolve();
        return this.mutate(contents => {
            const confirmedAutoClose = { ...contents.confirmedAutoClose };
            for (const leg of legs) {
                confirmedAutoClose[confirmedLegKey(leg.clientOrderIndex, leg.triggerPrice)] = leg;
            }
            return { contents: { ...contents, confirmedAutoClose }, value: undefined };
        });
    }

    async confirmedAutoCloseLegs(): Promise<PerpsConfirmedAutoCloseLeg[]> {
        return Object.values((await this.read()).confirmedAutoClose);
    }

    savePlacement(placement: PerpsLimitPlacement): Promise<void> {
        return this.mutate(contents => ({
            contents: {
                ...contents,
                placements: {
                    ...contents.placements,
                    [limitPlacementKey(placement.marketId, placement.clientOrderIndex)]: placement
                }
            },
            value: undefined
        }));
    }

    async allPlacements(): Promise<PerpsLimitPlacement[]> {
        return Object.values((await this.read()).placements);
    }

    /**
     * Drops entries the venue can no longer act on. An entry stays while
     * anything it holds can still reach the venue (a signed payload until its
     * transaction expires, an order until it stops resting) plus a grace
     * period: dropping it earlier would forget an order that is still live
     * and let a retry place a second one.
     */
    cleanupPending(): Promise<void> {
        return this.mutate(contents => {
            const now = Date.now();
            const keep = (pending: PerpsPendingTradingAction) => {
                const deadlines = (pending.signedSteps ?? []).map(
                    step => step.transactionExpiryUnixMs
                );
                if (pending.expiresAtMillis !== undefined) deadlines.push(pending.expiresAtMillis);
                if (deadlines.length === 0) {
                    return pending.createdAtMillis > now - PENDING_RETENTION_MS;
                }
                return now < Math.max(...deadlines) + SETTLEMENT_GRACE_MS;
            };
            const pending = Object.fromEntries(
                Object.entries(contents.pending).filter(([, action]) => keep(action))
            );
            const placements = Object.fromEntries(
                Object.entries(contents.placements).filter(
                    ([, placement]) => now < placement.expiresAtMillis + SETTLEMENT_GRACE_MS
                )
            );
            const confirmedAutoClose = Object.fromEntries(
                Object.entries(contents.confirmedAutoClose).filter(
                    ([, leg]) => now - leg.confirmedAtMillis < CONFIRMED_LEG_RETENTION_MS
                )
            );
            const unchanged =
                Object.keys(pending).length === Object.keys(contents.pending).length &&
                Object.keys(placements).length === Object.keys(contents.placements).length &&
                Object.keys(confirmedAutoClose).length ===
                    Object.keys(contents.confirmedAutoClose).length;
            return {
                contents: unchanged
                    ? contents
                    : { ...contents, pending, placements, confirmedAutoClose },
                value: undefined
            };
        });
    }

    private mutate<T>(
        change: (contents: Contents) => { contents: Contents; value: T }
    ): Promise<T> {
        return perpsExclusive(this.key, async () => {
            const current = await this.read();
            const { contents, value } = change(current);
            if (contents !== current) await this.storage.set(this.key, encode(contents));
            return value;
        });
    }

    /**
     * A document that cannot be read is kept under a second key as evidence
     * of what may still be on the venue, and the journal starts over. Records
     * that do not parse are left out one by one.
     */
    private async read(): Promise<Contents> {
        const stored = await this.storage.get<string>(this.key);
        if (stored === null || stored === undefined) return empty();
        let root: unknown;
        try {
            root = JSON.parse(stored);
        } catch {
            root = undefined;
        }
        if (!isRecord(root) || !isRecord(root.pending)) {
            await keepUnreadablePerpsJournal(this.storage, this.walletId, this.key, stored);
            await this.storage.delete(this.key);
            return empty();
        }
        if (typeof root.version === 'number' && root.version > CURRENT_VERSION) {
            throw new PerpsTradingError(
                'protocolFailure',
                `pending journal version ${root.version} is newer than this build reads`
            );
        }
        return {
            version: CURRENT_VERSION,
            pending: readable(root.pending, revivePending),
            placements: readable(root.placements, revivePlacement),
            confirmedAutoClose: readable(root.confirmedAutoClose, reviveConfirmedLeg)
        };
    }
}
