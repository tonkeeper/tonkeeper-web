import { useCallback, useEffect } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { PERPS_USDC_DECIMALS } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAmount';
import { Account } from '@tonkeeper/core/dist/entries/account';
import { getMultichainWalletAsset } from '@tonkeeper/core/dist/service/multichainWalletService';
import {
    parsePerpsFundingAssetId,
    PERPS_WITHDRAW_DESTINATION_IDS
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import {
    PerpsPendingWithdrawal,
    PerpsWithdrawJournal
} from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawJournal';
import {
    markPerpsWithdrawalSeen,
    perpsWithdrawPollDelayMs,
    recoverPerpsWithdrawals
} from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawRecovery';
import {
    payPerpsWithdrawal,
    PerpsWithdrawReview,
    reviewPerpsWithdrawal
} from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawService';
import { createPerpsApi } from '@tonkeeper/core/dist/service/perps/perpsApi';

import { useAppSdk } from '../../hooks/appSdk';
import { anyOfKeysParts, QueryKey } from '../../libs/queryKey';
import { PerpsDepositAsset } from '../../pages/home/multichain/perps/deposit/PerpsDepositAssetCell';
import { getAccountSecret } from '../mnemonic';
import { useMultichainWalletAssets } from '../multichain/useMultichainWalletAssets';
import { useUserFiat } from '../fiat';
import { useActiveAccount } from '../wallet';
import { usePerpsAccount } from './usePerpsAccount';
import { usePerpsSecurityConfig } from './usePerpsDeposit';
import { useIsPerpsEnabled } from './usePerpsEnabled';

/** A quote is asked again this long before it expires, so the one on screen can always be signed. */
const REQUOTE_BEFORE_EXPIRY_MS = 5_000;
const MIN_REQUOTE_INTERVAL_MS = 2_000;
/** The withdraw journal is kept per backend environment; web talks to production only. */
const PERPS_ENVIRONMENT = 'mainnet';

/** The wallet asset a withdrawal pays out in. */
export interface PerpsWithdrawDestination {
    assetId: string;
    symbol: string;
    decimals: number;
}

const recipientOf = (account: Account, assetId: string): string | undefined => {
    const network = parsePerpsFundingAssetId(assetId)?.network;
    if (!network || account.type !== 'multichain') return undefined;
    const wallet =
        network === 'ton'
            ? account.activeTonWallet
            : network === 'btc' || network === 'tron'
            ? account.getWalletByChain(network)
            : account.getWalletByChain('evm');
    return wallet?.rawAddress;
};

/** The wallet's own address on the chain the asset lives on: where the payout goes. */
const useWithdrawRecipient = (assetId: string): string | undefined =>
    recipientOf(useActiveAccount(), assetId);

/**
 * What a withdrawal can pay out in, as both native apps offer it: the fixed
 * list, whether the wallet holds, hides or never held each asset, less the
 * ones it has no address for, the largest holding first. An asset the
 * portfolio does not carry is read on its own for its name, icon and price;
 * that read marks a never-held asset hidden, which does not matter here.
 */
export const usePerpsWithdrawDestinations = (): {
    assets: PerpsDepositAsset[];
    isLoading: boolean;
} => {
    const account = useActiveAccount();
    const fiat = useUserFiat();
    const credentials = multichainApiWalletCredentials(account);
    const { data: portfolio, isLoading: portfolioLoading } = useMultichainWalletAssets();
    const held = new Map(
        (portfolio?.assets ?? []).map(asset => [asset.assetId.toLowerCase(), asset])
    );
    const missing = portfolio
        ? PERPS_WITHDRAW_DESTINATION_IDS.filter(id => !held.has(id.toLowerCase()))
        : [];
    const singles = useQueries({
        queries: missing.map(assetId => ({
            queryKey: [
                QueryKey.multichainWalletAssets,
                'single',
                credentials?.walletId,
                fiat,
                assetId
            ],
            queryFn: () =>
                getMultichainWalletAsset({
                    walletId: credentials!.walletId,
                    walletAuthKey: credentials?.walletAuthKey,
                    currency: fiat,
                    assetId
                }),
            enabled: credentials !== undefined,
            retry: false,
            refetchOnWindowFocus: false,
            staleTime: 60_000
        }))
    });
    const loaded = new Map(
        singles.flatMap(query =>
            query.data ? [[query.data.assetId.toLowerCase(), query.data]] : []
        )
    );

    const assets = PERPS_WITHDRAW_DESTINATION_IDS.flatMap(id => {
        const asset = held.get(id.toLowerCase()) ?? loaded.get(id.toLowerCase());
        if (!asset || !recipientOf(account, id)) return [];
        const destination: PerpsDepositAsset = {
            assetId: asset.assetId,
            symbol: asset.symbol,
            decimals: asset.decimals,
            image: asset.image,
            balance: new BigNumber(asset.balance).shiftedBy(-asset.decimals),
            price: asset.price
        };
        return [destination];
    });
    // A stable sort keeps the list's own order among equal holdings.
    const value = (asset: PerpsDepositAsset) => asset.balance.times(asset.price ?? 0);
    assets.sort((a, b) => value(b).comparedTo(value(a)));

    return {
        assets,
        isLoading:
            portfolioLoading ||
            singles.some(query => query.isLoading && query.fetchStatus !== 'idle')
    };
};

const journalOf = (sdk: ReturnType<typeof useAppSdk>, walletId: string) =>
    new PerpsWithdrawJournal(sdk.storage, walletId, PERPS_ENVIRONMENT);

export const perpsWithdrawBudgetUnits = (amountUsd: BigNumber): bigint =>
    BigInt(amountUsd.shiftedBy(PERPS_USDC_DECIMALS).integerValue(BigNumber.ROUND_DOWN).toFixed(0));

export type PerpsWithdrawReviewState =
    | { kind: 'loading' }
    | { kind: 'ready'; review: PerpsWithdrawReview }
    | { kind: 'refused'; error: unknown };

/**
 * The quote the confirmation states. It is renewed shortly before it
 * expires, so the one on screen is the one that is signed; `paused` stops
 * the renewal while the withdrawal is being sent.
 */
export const usePerpsWithdrawReview = (
    destination: PerpsWithdrawDestination,
    amountUsd: BigNumber,
    paused: boolean,
    enabled = true
): PerpsWithdrawReviewState => {
    const credentials = multichainApiWalletCredentials(useActiveAccount());
    const { data: perpsAccount } = usePerpsAccount();
    const { security, isReady } = usePerpsSecurityConfig();
    const recipient = useWithdrawRecipient(destination.assetId);
    const accountIndex = perpsAccount?.kind === 'active' ? perpsAccount.accountIndex : undefined;
    const budget = perpsWithdrawBudgetUnits(amountUsd).toString();

    const query = useQuery<PerpsWithdrawReview, unknown>(
        [
            QueryKey.perpsWithdrawReview,
            credentials?.walletId,
            destination.assetId,
            recipient,
            budget,
            accountIndex
        ],
        ({ signal }) =>
            reviewPerpsWithdrawal(
                createPerpsApi(credentials!),
                {
                    destinationAssetId: destination.assetId,
                    destinationSymbol: destination.symbol,
                    destinationDecimals: destination.decimals,
                    recipient: recipient!,
                    budgetUnits: BigInt(budget),
                    accountIndex: BigInt(accountIndex!),
                    security
                },
                signal
            ),
        {
            enabled:
                enabled &&
                credentials !== undefined &&
                recipient !== undefined &&
                accountIndex !== undefined &&
                isReady,
            retry: false,
            cacheTime: 0,
            staleTime: 0,
            refetchOnWindowFocus: false,
            refetchInterval: review =>
                paused || !review
                    ? false
                    : Math.max(
                          review.quote.expiresAtMs - Date.now() - REQUOTE_BEFORE_EXPIRY_MS,
                          MIN_REQUOTE_INTERVAL_MS
                      )
        }
    );

    if (!credentials || !recipient || perpsAccount?.kind === 'inactive') {
        return { kind: 'refused', error: undefined };
    }
    if (query.data && (paused || !query.isError)) return { kind: 'ready', review: query.data };
    if (query.isError) return { kind: 'refused', error: query.error };
    return { kind: 'loading' };
};

/**
 * Asks for a fresh review of an amount at once, for a payment that finds its
 * quote lapsed and quotes again in the same tap.
 */
export const usePerpsWithdrawReviewer = (destination: PerpsWithdrawDestination) => {
    const credentials = multichainApiWalletCredentials(useActiveAccount());
    const { data: perpsAccount } = usePerpsAccount();
    const { security } = usePerpsSecurityConfig();
    const recipient = useWithdrawRecipient(destination.assetId);
    return (amountUsd: BigNumber): Promise<PerpsWithdrawReview> => {
        if (!credentials || !recipient || perpsAccount?.kind !== 'active') {
            return Promise.reject(new Error('A perps account is required'));
        }
        return reviewPerpsWithdrawal(createPerpsApi(credentials), {
            destinationAssetId: destination.assetId,
            destinationSymbol: destination.symbol,
            destinationDecimals: destination.decimals,
            recipient,
            budgetUnits: perpsWithdrawBudgetUnits(amountUsd),
            accountIndex: BigInt(perpsAccount.accountIndex),
            security
        });
    };
};

/**
 * Sends a reviewed withdrawal: unlocks the seed (the transfer carries the
 * owner's signature as well as the trading key's), then signs and sends it.
 * Answers the withdrawal's operation id.
 */
export const usePayPerpsWithdraw = () => {
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const client = useQueryClient();
    const credentials = multichainApiWalletCredentials(account);
    const { security } = usePerpsSecurityConfig();

    return useMutation<string, unknown, PerpsWithdrawReview>(async review => {
        if (!credentials) throw new Error('A multichain wallet is required');
        const secret = await getAccountSecret(sdk, account.id);
        if (secret.type !== 'mnemonic') {
            throw new Error('A perps withdrawal requires a mnemonic account');
        }
        try {
            return await payPerpsWithdrawal({
                api: createPerpsApi(credentials),
                storage: sdk.storage,
                wallet: credentials,
                journal: journalOf(sdk, credentials.walletId),
                mnemonic: secret.mnemonic,
                review,
                security
            });
        } finally {
            await client.invalidateQueries(
                anyOfKeysParts(
                    QueryKey.perpsAccount,
                    QueryKey.perpsWithdrawals,
                    QueryKey.perpsStoredAccount
                )
            );
        }
    });
};

/**
 * The wallet's withdrawals that are on their way or have just ended, kept
 * up to date while one is in flight: each pass reads the relay's status. It
 * survives a reload, as the withdrawals are read from the journal. A payout
 * refreshes the perps account, the wallet's assets and its history, so the
 * history row settles together with the notice.
 */
export const usePerpsWithdrawals = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    const enabled = useIsPerpsEnabled();
    const credentials = multichainApiWalletCredentials(useActiveAccount());
    const walletId = credentials?.walletId;

    const { data } = useQuery<PerpsPendingWithdrawal[], Error>(
        [QueryKey.perpsWithdrawals, walletId],
        () =>
            recoverPerpsWithdrawals({
                api: createPerpsApi(credentials!),
                journal: journalOf(sdk, walletId!),
                walletId: walletId!
            }),
        {
            enabled: enabled && credentials !== undefined,
            retry: false,
            refetchOnWindowFocus: false,
            refetchInterval: withdrawals =>
                (withdrawals && perpsWithdrawPollDelayMs(withdrawals)) ?? false
        }
    );

    const settled = (data ?? [])
        .filter(w => w.stage === 'settled' && w.seenAtMillis === undefined)
        .map(w => w.operationId)
        .join();
    useEffect(() => {
        if (!settled) return;
        client.invalidateQueries(
            anyOfKeysParts(
                QueryKey.multichainWalletAssets,
                QueryKey.perpsAccount,
                QueryKey.multichainActivity
            )
        );
    }, [settled, client]);

    const markSeen = useCallback(
        async (operationId: string) => {
            if (!walletId) return;
            await markPerpsWithdrawalSeen(journalOf(sdk, walletId), operationId);
            await client.invalidateQueries([QueryKey.perpsWithdrawals, walletId]);
        },
        [sdk, client, walletId]
    );

    return { withdrawals: data ?? [], markSeen };
};
