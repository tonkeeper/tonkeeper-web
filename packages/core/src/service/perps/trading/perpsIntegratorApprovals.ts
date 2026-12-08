import { chainkit, loadChainkit } from '../../../chains/chainkitLoader';
import type { Integrator } from '../../../perpsApiGenerated';
import type { IStorage } from '../../../Storage';
import { loadPerpetual } from '../perpsTradingKey';
import { perpsIntegratorApprovalKey } from '../perpsWalletData';
import type { PerpsServerClock } from './perpsServerClock';
import type { PerpsSubmitLane } from './perpsSubmitLane';
import { PerpsTradingError } from './perpsTradingError';
import type { PerpsAccountSession, PerpsIntegratorApprovals } from './perpsTradingSubmit';

const RENEWAL_WINDOW_MS = 86_400_000;

/** What one approval covers: a changed fee schedule or account needs a new one. */
interface ApprovalKey {
    accountIndex: string;
    integratorAccountIndex: number;
    maxPerpsTakerFee: number;
    maxPerpsMakerFee: number;
    maxSpotTakerFee: number;
    maxSpotMakerFee: number;
}

interface RecordedApproval {
    key: ApprovalKey;
    expiryUnixMs: number;
}

export interface PerpsPreparedIntegratorApproval {
    readonly integrator: Integrator;
    readonly key: ApprovalKey;
    /** The seed the owner's half of the approval is signed with; held only until it is sent. */
    readonly mnemonic: string[];
}

const sameKey = (a: ApprovalKey, b: ApprovalKey): boolean =>
    a.accountIndex === b.accountIndex &&
    a.integratorAccountIndex === b.integratorAccountIndex &&
    a.maxPerpsTakerFee === b.maxPerpsTakerFee &&
    a.maxPerpsMakerFee === b.maxPerpsMakerFee &&
    a.maxSpotTakerFee === b.maxSpotTakerFee &&
    a.maxSpotMakerFee === b.maxSpotMakerFee;

/**
 * Lighter takes the integrator's fee only from an account that approved its
 * schedule. The approval is signed by the trading key and by the wallet's
 * Ethereum owner key, sent before the first order that needs it, and renewed
 * within a day (or half its lifetime) of its expiry. It covers every market of
 * the account, so this device records the last one it sent.
 */
export class PerpsIntegratorApprovalStore
    implements PerpsIntegratorApprovals<PerpsPreparedIntegratorApproval>
{
    private readonly storageKey: string;

    constructor(
        private readonly deps: {
            walletId: string;
            storage: IStorage;
            serverClock: PerpsServerClock;
            readIntegrator: () => Promise<Integrator>;
            tradingKeyHex: () => Promise<string | undefined>;
            /** Asks for the seed; rejects when the password prompt is closed. */
            mnemonic: () => Promise<string[]>;
        }
    ) {
        this.storageKey = perpsIntegratorApprovalKey(deps.walletId);
    }

    async prepare(
        session: PerpsAccountSession,
        mayAskForSeed: boolean
    ): Promise<PerpsPreparedIntegratorApproval | undefined> {
        const integrator = await this.deps.readIntegrator();
        if (integrator.integratorAccountIndex === 0) {
            await this.clear();
            return undefined;
        }
        if (!(integrator.approvalTtlMs > 0)) {
            throw new PerpsTradingError('validation', 'integrator approval ttl must be positive');
        }
        const key: ApprovalKey = {
            accountIndex: session.accountIndex.toString(),
            integratorAccountIndex: integrator.integratorAccountIndex,
            maxPerpsTakerFee: integrator.maxPerpsTakerFee,
            maxPerpsMakerFee: integrator.maxPerpsMakerFee,
            maxSpotTakerFee: integrator.maxSpotTakerFee,
            maxSpotMakerFee: integrator.maxSpotMakerFee
        };
        if (await this.holds(key, integrator.approvalTtlMs)) return undefined;
        if (!mayAskForSeed) {
            throw new PerpsTradingError('activationCanceled', 'integrator approval needs the seed');
        }

        let mnemonic: string[];
        try {
            mnemonic = await this.deps.mnemonic();
        } catch (e) {
            throw new PerpsTradingError('activationCanceled', 'integrator approval', e);
        }
        return { integrator, key, mnemonic };
    }

    async submit(
        approval: PerpsPreparedIntegratorApproval,
        session: PerpsAccountSession,
        lane: PerpsSubmitLane
    ): Promise<void> {
        const { integrator } = approval;
        if (await this.holds(approval.key, integrator.approvalTtlMs)) return;
        const tradingKeyHex = await this.deps.tradingKeyHex();
        if (!tradingKeyHex) throw new PerpsTradingError('credentialsRevoked');

        const [kit, perpetual] = await Promise.all([loadChainkit(), loadPerpetual()]);
        await this.deps.serverClock.sync();
        const now = this.deps.serverClock.signingNowMs();
        const approvalExpiry = now + integrator.approvalTtlMs;
        const expiredAt = BigInt(now) + chainkit().Perpetual.Companion.lighterDefaultTxExpiryMs;
        const txClient = perpetual.newTxClient(
            tradingKeyHex,
            session.accountIndex,
            session.apiKeyIndex,
            chainkit().Perpetual.Companion.lighterChainId
        );
        const owner = perpetual.account.keySource(
            kit.CryptoWallet.Companion.fromMnemonic(approval.mnemonic.join(' '))
        );
        // A refused transaction leaves the cursor past a nonce Lighter never used,
        // and unlike an order step the approval has no re-sign to recover from that.
        await lane.resyncNonce();
        const nonce = await lane.nextNonce();
        try {
            const signed = await txClient.approveIntegrator(
                BigInt(integrator.integratorAccountIndex),
                integrator.maxPerpsTakerFee,
                integrator.maxPerpsMakerFee,
                integrator.maxSpotTakerFee,
                integrator.maxSpotMakerFee,
                BigInt(approvalExpiry),
                nonce,
                expiredAt,
                owner
            );
            await lane.send(signed.txType, signed.txInfo, signed.txHash, nonce);
        } catch (e) {
            await lane.resyncNonce().catch(() => undefined);
            throw e;
        }
        const recorded: RecordedApproval = { key: approval.key, expiryUnixMs: approvalExpiry };
        await this.deps.storage.set(this.storageKey, recorded).catch(() => undefined);
    }

    forget(): Promise<void> {
        return this.clear().catch(() => undefined);
    }

    private async holds(key: ApprovalKey, ttlMs: number): Promise<boolean> {
        const recorded = await this.deps.storage
            .get<RecordedApproval>(this.storageKey)
            .catch(() => null);
        if (!recorded) return false;
        await this.deps.serverClock.sync();
        const renewalDeadline =
            this.deps.serverClock.signingNowMs() + Math.min(RENEWAL_WINDOW_MS, ttlMs / 2);
        return sameKey(recorded.key, key) && recorded.expiryUnixMs >= renewalDeadline;
    }

    private async clear(): Promise<void> {
        await this.deps.storage.delete(this.storageKey);
    }
}
