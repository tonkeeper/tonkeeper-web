import type { IStorage } from '../../Storage';
import type { MultichainActivity } from '../multichainActivityService';
import { MultichainPerpsSide, perpsActivityKind, perpsMetaOf } from '../multichainPerpsActivity';
import { perpsMarketIdFromAssetId } from './perpsMarkets';
import { perpsExclusive } from './trading/perpsExclusive';
import { perpsEventNoticesKey } from './perpsWalletData';

/** What the venue did to the account without a confirm in this app. */
export type PerpsEventNoticeKind = 'orderFilled' | 'takeProfit' | 'stopLoss' | 'liquidated';

export interface PerpsEventNotice {
    readonly id: string;
    readonly kind: PerpsEventNoticeKind;
    readonly atMillis: number;
    readonly marketId?: number;
    readonly symbol?: string;
    readonly side?: MultichainPerpsSide;
}

/** A trade this app sent that fills at once, so the feed row it makes was already reported. */
export interface PerpsOwnFill {
    readonly marketId: number;
    readonly sentAtMillis: number;
}

/**
 * The feed's row time is on the server clock and the send time on this
 * device's; the window takes in both the skew and how late a fill is indexed.
 */
const OWN_FILL_EARLIEST_MS = 60_000;
const OWN_FILL_LATEST_MS = 180_000;

/** Missed while the app was closed: older events are history, not news. */
const NOTICE_MAX_AGE_MS = 24 * 60 * 60_000;
/** One read never queues more than this; the rest are in history. */
const NOTICES_PER_READ = 3;
/** More than one feed page, so a row still on the page is never forgotten. */
const SEEN_KEPT = 200;

/** Fields of a row come from the backend: each is cut before it joins the stored key. */
const KEY_PART_MAX_LENGTH = 64;

/**
 * The feed carries no row id. Type, time and market name one row: a row
 * keeps them as it moves down the feed.
 */
const activityKey = (activity: MultichainActivity): string => {
    const meta = perpsMetaOf(activity);
    return [
        activity.activityType,
        activity.blockTimeMs,
        meta.assetId ?? meta.symbol ?? '',
        meta.side ?? ''
    ]
        .map(part => String(part).slice(0, KEY_PART_MAX_LENGTH))
        .join('|');
};

const noticeKindOf = (activity: MultichainActivity): PerpsEventNoticeKind | undefined => {
    switch (perpsActivityKind(activity)) {
        case 'opened':
        case 'increased':
            return 'orderFilled';
        case 'take_profit':
            return 'takeProfit';
        case 'stop_loss':
            return 'stopLoss';
        case 'liquidated':
            return 'liquidated';
        default:
            return undefined;
    }
};

export const perpsEventNoticeOf = (activity: MultichainActivity): PerpsEventNotice | undefined => {
    const kind = noticeKindOf(activity);
    if (!kind) return undefined;
    const meta = perpsMetaOf(activity);
    return {
        id: activityKey(activity),
        kind,
        atMillis: activity.blockTimeMs,
        marketId: meta.assetId ? perpsMarketIdFromAssetId(meta.assetId) : undefined,
        symbol: meta.symbol,
        side: meta.side
    };
};

/**
 * Whether a fill is the one a trade sent from this app made. A row that does
 * not name its market matches a trade on any market, so a doubt ends in
 * silence rather than in a second toast for the same trade.
 */
export const isPerpsOwnFill = (
    notice: PerpsEventNotice,
    ownFills: readonly PerpsOwnFill[]
): boolean =>
    notice.kind === 'orderFilled' &&
    ownFills.some(
        own =>
            (notice.marketId === undefined || notice.marketId === own.marketId) &&
            notice.atMillis >= own.sentAtMillis - OWN_FILL_EARLIEST_MS &&
            notice.atMillis <= own.sentAtMillis + OWN_FILL_LATEST_MS
    );

interface Contents {
    readonly version: 1;
    /** Newest first. */
    readonly seen: readonly string[];
}

const isContents = (value: unknown): value is Contents =>
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as Contents).seen) &&
    (value as Contents).seen.every(id => typeof id === 'string');

/**
 * Which perps feed rows the wallet was already told about, kept per wallet
 * so a row is reported once across reloads and tabs. The first read of a
 * wallet only learns the feed: what happened before is in history.
 */
export class PerpsEventNoticeLedger {
    private readonly key: string;

    constructor(private readonly storage: IStorage, walletId: string) {
        this.key = perpsEventNoticesKey(walletId);
    }

    /**
     * The rows of `activities` not reported yet, as notices, oldest first.
     * Every row it returns, and every row it passes over, is marked seen
     * before it returns. A pending row is left for a later read.
     */
    admit(
        activities: readonly MultichainActivity[],
        args: { nowMillis: number; ownFills: readonly PerpsOwnFill[] }
    ): Promise<PerpsEventNotice[]> {
        return perpsExclusive(this.key, async () => {
            const settled = activities.filter(activity => activity.status !== 'pending');
            const stored = await this.read();
            const seen = new Set(stored?.seen ?? []);
            const fresh = settled.filter(activity => !seen.has(activityKey(activity)));
            if (stored && fresh.length === 0) return [];

            const freshKeys = Array.from(new Set(fresh.map(activityKey)));
            try {
                await this.storage.set<Contents>(this.key, {
                    version: 1,
                    seen: [...freshKeys, ...(stored?.seen ?? [])].slice(0, SEEN_KEPT)
                });
            } catch {
                // A full quota must not stop the notices; the rows are offered again next read.
            }
            if (!stored) return [];

            return fresh
                .filter(activity => activity.status === 'confirmed')
                .map(perpsEventNoticeOf)
                .filter((notice): notice is PerpsEventNotice => notice !== undefined)
                .filter(notice => args.nowMillis - notice.atMillis <= NOTICE_MAX_AGE_MS)
                .filter(notice => !isPerpsOwnFill(notice, args.ownFills))
                .sort((a, b) => b.atMillis - a.atMillis)
                .slice(0, NOTICES_PER_READ)
                .reverse();
        });
    }

    private async read(): Promise<Contents | undefined> {
        const stored = await this.storage.get<unknown>(this.key);
        return isContents(stored) ? stored : undefined;
    }
}
