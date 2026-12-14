import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';
import { useLocation } from 'react-router-dom';

import {
    PerpsEntryPoint,
    perpsFundingBalanceBucket,
    perpsHoldsFunds
} from '@tonkeeper/core/dist/analytics/perps';
import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { parsePerpsFundingAssetId } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import { PerpsAccountState } from '@tonkeeper/core/dist/service/perps/perpsAccount';
import { PerpsPortfolio } from '@tonkeeper/core/dist/service/perps/perpsPositions';

import {
    perpsDollarPrice,
    PerpsMarketFrom,
    perpsUsdValue,
    PerpsSectionFacts,
    usePerpsAnalytics
} from '../../hooks/analytics/perps';
import { useNavigate } from '../../hooks/router/useNavigate';
import { QueryKey } from '../../libs/queryKey';
import { perpsMarketPath } from '../../libs/routes';
import { useUserFiat } from '../fiat';
import { MultichainWalletAssetsData } from '../multichain/useMultichainWalletAssets';
import { useActiveAccount } from '../wallet';
import { usePerpsRegionRestricted } from './usePerpsEnabled';

/**
 * Where the navigation in flight enters Perps from. It is set right before
 * the navigation and read by the section as it opens or follows the route,
 * so it never outlives that one navigation.
 */
let pendingEntry: PerpsEntryPoint | undefined;

const takePendingEntry = () => {
    const entry = pendingEntry;
    pendingEntry = undefined;
    return entry;
};

interface PendingMarketSource {
    from: PerpsMarketFrom;
    entry?: PerpsEntryPoint;
}

/** What opens the next market page; read once by the page as it opens. */
let pendingMarketSource: PendingMarketSource | undefined;

const takePendingMarketSource = (): PendingMarketSource => {
    const source = pendingMarketSource ?? { from: 'other' };
    pendingMarketSource = undefined;
    return source;
};

/** `opensMarket`: the entry leads straight to a market page, not to the Perps home. */
export const markPerpsEntry = (entry: PerpsEntryPoint, opensMarket = false) => {
    pendingEntry = entry;
    pendingMarketSource = opensMarket ? { from: 'entry', entry } : undefined;
};

/** Opens a market page from a list or a row inside the section. */
export const useOpenPerpsMarket = () => {
    const navigate = useNavigate();
    return useCallback(
        (marketId: number, from: PerpsMarketFrom) => {
            pendingMarketSource = { from };
            navigate(perpsMarketPath(marketId));
        },
        [navigate]
    );
};

/** The section event of this entry is out; `perps_market_opened` of an entry follows it. */
let sectionReported = false;
let queuedMarketOpened: (() => void) | undefined;

/** Sends `perps_market_opened` once per opening of a market page. */
export const usePerpsMarketOpened = (marketId: number) => {
    const analytics = usePerpsAnalytics();
    const reported = useRef<number>();
    useEffect(() => {
        if (reported.current === marketId) return;
        reported.current = marketId;
        const { from, entry } = takePendingMarketSource();
        const send = () => void analytics.marketOpened(marketId, from, entry);
        // The section event goes out first; an entry that opens a market is still waiting for it.
        if (from === 'entry' && !sectionReported) queuedMarketOpened = send;
        else send();
    }, [marketId, analytics]);
};

/** Whether the Perps account holds funds; unknown until its state is read. */
export const perpsAccountHoldsFunds = (
    account: PerpsAccountState | undefined,
    positionsCount: number | undefined
): boolean | undefined => {
    if (!account) return undefined;
    if (account.kind !== 'active') return false;
    return perpsHoldsFunds(account.availableBalance, positionsCount);
};

/**
 * What the caches already hold about the wallet's Perps funds, read without
 * a request: the account state and positions, and the wallet's balances.
 */
const useReadPerpsSectionFacts = () => {
    const queryClient = useQueryClient();
    const credentials = multichainApiWalletCredentials(useActiveAccount());
    const fiat = useUserFiat();
    return useCallback((): PerpsSectionFacts => {
        const walletId = credentials?.walletId;
        if (!walletId) return {};
        const account = queryClient.getQueryData<PerpsAccountState>([
            QueryKey.perpsAccount,
            walletId
        ]);
        const portfolio = queryClient.getQueryData<PerpsPortfolio>([
            QueryKey.perpsPositions,
            walletId
        ]);
        const assets = queryClient
            .getQueriesData<MultichainWalletAssetsData>([QueryKey.multichainWalletAssets, walletId])
            .find(([key, data]) => key[3] === fiat && data)?.[1]?.assets;

        const facts: PerpsSectionFacts = {
            hasPerpsBalance: perpsAccountHoldsFunds(account, portfolio?.positions.length)
        };
        if (assets) {
            const dollarPrice = perpsDollarPrice(fiat, assets);
            const holdings = assets.filter(
                asset => parsePerpsFundingAssetId(asset.assetId) !== undefined
            );
            const values = holdings
                .map(asset =>
                    perpsUsdValue(
                        new BigNumber(asset.balance).shiftedBy(-asset.decimals),
                        asset.price,
                        dollarPrice
                    )
                )
                .filter((value): value is BigNumber => value !== undefined)
                .map(value => value.toNumber());
            facts.balanceBucket = perpsFundingBalanceBucket(holdings.length, values);
        }
        return facts;
    }, [queryClient, credentials?.walletId, fiat]);
};

/** Navigates into the Perps section from one of its in-app placements. */
export const useOpenPerps = () => {
    const navigate = useNavigate();
    return useCallback(
        (path: string, entry: PerpsEntryPoint) => {
            markPerpsEntry(entry, path.startsWith(perpsMarketPath('')));
            navigate(path);
        },
        [navigate]
    );
};

/**
 * Sends `perps_section_opened` once per entry into the section, once it is
 * known to be on. Moving between the section's own routes sends nothing.
 */
export const usePerpsSectionOpened = (enabled: boolean) => {
    const analytics = usePerpsAnalytics();
    const restricted = usePerpsRegionRestricted();
    const readFacts = useReadPerpsSectionFacts();
    const { key } = useLocation();
    const entry = useRef<PerpsEntryPoint>();
    const sent = useRef(false);

    useEffect(() => {
        const taken = takePendingEntry();
        if (entry.current === undefined) entry.current = taken ?? 'other';
        if (!enabled || sent.current) return;
        sent.current = true;
        void analytics.sectionOpened(
            entry.current,
            restricted ? 'restricted' : 'available',
            readFacts()
        );
        sectionReported = true;
        const queued = queuedMarketOpened;
        queuedMarketOpened = undefined;
        queued?.();
    }, [key, enabled, analytics, restricted, readFacts]);

    useEffect(
        () => () => {
            sectionReported = false;
            queuedMarketOpened = undefined;
        },
        []
    );
};
