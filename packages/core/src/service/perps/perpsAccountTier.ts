import { delay } from '../../utils/common';
import { perpsLighterAuth } from './perpsAccountSession';
import { PerpsApi, toPerpsApiError } from './perpsApi';
import { isAmbiguousPerpsError } from './trading/perpsTradingError';
import { toPerpsTradingError } from './trading/perpsTradingErrorMapper';

export type PerpsAccountTierTrigger = 'activation' | 'resolve' | 'trade';

const UPGRADABLE_TIER = 'standard';
const TARGET_TIER = 'plus';
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;
const RECHECK_INTERVAL_MS = 60_000;
const TRADE_WAIT_MS = 3000;

/**
 * Lighter opens every account on Standard and takes no integrator fee from
 * it, so the account is moved to Plus. Premium pays the fee too, and leaving
 * it is a downgrade, so only Standard is changed. Nothing is persisted:
 * Lighter is the record. A settled account is not read again for the life of
 * the app; an unsettled one at most once a minute on resolve, at once on
 * activation and before a trade.
 */
export class PerpsAccountTierUpgrader {
    private readonly settled = new Set<string>();

    private readonly checkedAt = new Map<string, number>();

    private readonly running = new Map<string, Promise<void>>();

    constructor(
        private readonly options: {
            retryDelayMs: number;
            tradeWaitMs: number;
            now: () => number;
            sleep: (ms: number) => Promise<unknown>;
        } = {
            retryDelayMs: RETRY_DELAY_MS,
            tradeWaitMs: TRADE_WAIT_MS,
            now: Date.now,
            sleep: delay
        }
    ) {}

    /** Never rejects. A trade waits for an unsettled account only so long, then goes on. */
    async ensurePlus(args: {
        accountIndex: bigint;
        trigger: PerpsAccountTierTrigger;
        readTier: () => Promise<string>;
        changeTier: (tier: string) => Promise<void>;
    }): Promise<void> {
        const key = args.accountIndex.toString();
        if (this.settled.has(key)) return;
        let task = this.running.get(key);
        if (!task) {
            const now = this.options.now();
            const checkedAt = this.checkedAt.get(key);
            if (
                args.trigger === 'resolve' &&
                checkedAt !== undefined &&
                now - checkedAt < RECHECK_INTERVAL_MS
            ) {
                return;
            }
            this.checkedAt.set(key, now);
            task = this.run(key, args.readTier, args.changeTier).finally(() =>
                this.running.delete(key)
            );
            this.running.set(key, task);
        }
        if (args.trigger !== 'trade') return task;
        await Promise.race([task, this.options.sleep(this.options.tradeWaitMs)]);
    }

    private async run(
        key: string,
        readTier: () => Promise<string>,
        changeTier: (tier: string) => Promise<void>
    ): Promise<void> {
        for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
            try {
                const tier = (await readTier()).toLowerCase();
                if (tier === UPGRADABLE_TIER) await changeTier(TARGET_TIER);
                this.settled.add(key);
                return;
            } catch (e) {
                const error = await toPerpsTradingError(e).catch(() => undefined);
                if (attempt >= ATTEMPTS || !error || !isAmbiguousPerpsError(error.kind)) return;
                await this.options.sleep(this.options.retryDelayMs);
            }
        }
    }
}

const upgrader = new PerpsAccountTierUpgrader();

/**
 * Moves the account to Plus with the trading key this session already holds.
 * Without one it does nothing and leaves it to the next trigger: the password
 * is never asked for the tier alone. tk-perps reads the tier with the
 * read-only token, so a missing token is issued once and the read repeated.
 */
export const ensurePerpsPlusTier = async (args: {
    api: PerpsApi;
    accountIndex: bigint;
    trigger: PerpsAccountTierTrigger;
    tradingKeyHex: string | undefined;
    reissueReadOnlyToken: () => Promise<boolean>;
}): Promise<void> => {
    const { api, accountIndex, tradingKeyHex } = args;
    if (!tradingKeyHex) return;
    const read = async () => (await api.account.getAccountTier()).name;
    await upgrader.ensurePlus({
        accountIndex,
        trigger: args.trigger,
        readTier: async () => {
            try {
                return await read();
            } catch (e) {
                const error = await toPerpsApiError(e);
                if (!error.isReadOnlyTokenUnavailable || !(await args.reissueReadOnlyToken())) {
                    throw error;
                }
                return read();
            }
        },
        changeTier: async newTier => {
            const lighterAuth = await perpsLighterAuth({ tradingKeyHex, accountIndex });
            await api.account.changeAccountTier({
                changeAccountTierRequest: { lighterAuth, newTier }
            });
        }
    });
};
