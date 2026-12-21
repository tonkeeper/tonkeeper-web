import { useCallback, useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import {
    getMultichainWalletAssets,
    MultichainWalletAsset
} from '@tonkeeper/core/dist/service/multichainWalletService';
import { PerpsDepositQuote } from '@tonkeeper/core/dist/service/perps/funding/perpsDepositQuote';
import { perpsRequoteDelayMs } from '@tonkeeper/core/dist/service/perps/funding/perpsDepositRequote';
import {
    perpsDepositCoinLimit,
    PerpsDepositRefusal,
    perpsDepositRefusalOf,
    quotePerpsDeposit
} from '@tonkeeper/core/dist/service/perps/funding/perpsDepositQuoteService';
import { parsePerpsFundingAssetId } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import { PerpsOperationSource } from '@tonkeeper/core/dist/service/perps/funding/perpsOperationSender';
import { chainKitAddressTypeOfWallet } from '@tonkeeper/core/dist/service/chainkit/chainKitClient';
import {
    ensurePerpsAccountBound,
    PerpsDepositOutcome,
    PerpsDepositReview,
    payPerpsDeposit,
    reviewPerpsDeposit
} from '@tonkeeper/core/dist/service/perps/funding/perpsDepositService';
import {
    PerpsKeyRegistration,
    perpsKeyRegistration
} from '@tonkeeper/core/dist/service/perps/funding/perpsKeyRegistration';
import {
    PerpsFundingJournal,
    PerpsPendingDeposit
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingJournal';
import {
    markPerpsDepositSeen,
    perpsDepositPollDelayMs,
    recoverPerpsDeposits
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingRecovery';
import { perpsTradingPublicKey } from '@tonkeeper/core/dist/service/perps/perpsAccountSession';
import { createPerpsApi } from '@tonkeeper/core/dist/service/perps/perpsApi';
import {
    PerpsSecurityConfig,
    verifiedPerpsSecurityConfig
} from '@tonkeeper/core/dist/service/perps/perpsSecurityConfig';
import { getPerpsAccountState } from '@tonkeeper/core/dist/service/perps/perpsAccount';
import {
    ensurePerpsTradingReady,
    recordPerpsOwnerAddress
} from '@tonkeeper/core/dist/service/perps/perpsAccountReadiness';
import { perpsTradingKey } from '@tonkeeper/core/dist/service/perps/perpsTradingKey';
import { loadChainkit } from '@tonkeeper/core/dist/chains/chainkitLoader';

import { useAppContext } from '../../hooks/appContext';
import { useAppSdk } from '../../hooks/appSdk';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { anyOfKeysParts, QueryKey } from '../../libs/queryKey';
import { getAccountSecret } from '../mnemonic';
import { useUserFiat } from '../fiat';
import { useActiveAccount } from '../wallet';
import { usePerpsAccount } from './usePerpsAccount';

const QUOTE_DEBOUNCE_MS = 400;
/** What MAX keeps back of GRAM when its fee cannot be priced: the swap's fixed reserve. */
const TON_UNPRICED_FEE_RESERVE = 1;
/** The funding journal is kept per backend environment; web talks to production only. */
const PERPS_ENVIRONMENT = 'mainnet';

export interface PerpsDepositSource {
    assetId: string;
    symbol: string;
    decimals: number;
    balance: BigNumber;
}

/**
 * The wallet's assets the backend takes a deposit from, as it lists them
 * (once each), and their ids in lowercase. Both stay unset when the listing
 * failed.
 */
export const usePerpsDepositSources = (): {
    assets: readonly MultichainWalletAsset[] | undefined;
    ids: ReadonlySet<string> | undefined;
    isLoading: boolean;
    /** A read is on its way, the first one or a refresh of a listing kept from earlier. */
    isFetching: boolean;
    /** The last read failed; `assets` may still hold an earlier listing. */
    isError: boolean;
} => {
    const credentials = multichainApiWalletCredentials(useActiveAccount());
    const fiat = useUserFiat();

    const { data, isLoading, isFetching, isError } = useQuery<MultichainWalletAsset[], Error>(
        [QueryKey.perpsDepositAssets, credentials?.walletId, fiat],
        async () => {
            const assets = new Map<string, MultichainWalletAsset>();
            let cursor: string | undefined;
            do {
                const page = await getMultichainWalletAssets({
                    ...credentials!,
                    currency: fiat,
                    capabilities: ['perp_deposit'],
                    showHidden: true,
                    cursor
                });
                page.assets.forEach(asset => {
                    const id = asset.assetId.toLowerCase();
                    if (!assets.has(id)) assets.set(id, asset);
                });
                cursor = page.nextCursor || undefined;
            } while (cursor);
            return [...assets.values()];
        },
        { enabled: credentials !== undefined, retry: 1, refetchOnWindowFocus: false }
    );
    const ids = useMemo(
        () => (data ? new Set(data.map(asset => asset.assetId.toLowerCase())) : undefined),
        [data]
    );
    return {
        assets: data,
        ids,
        isLoading: credentials !== undefined && isLoading,
        isFetching,
        isError
    };
};

/**
 * The backend's signed contract list, verified. `isReady` turns true once the
 * block has been read, with or without a config: a deposit is checked against
 * it, so nothing is quoted before.
 */
export const usePerpsSecurityConfig = () => {
    const sdk = useAppSdk();
    const { mainnetConfig } = useAppContext();
    const block = mainnetConfig.perps_security;
    const { data, isFetched } = useQuery<PerpsSecurityConfig | null, Error>(
        [QueryKey.perpsSecurityConfig, block?.signature],
        async () => (await verifiedPerpsSecurityConfig(sdk.storage, block)) ?? null,
        { staleTime: Infinity, retry: false }
    );
    return { security: data ?? undefined, isReady: isFetched };
};

const usePerpsDepositParties = (assetId: string | undefined) => {
    const account = useActiveAccount();
    const { security, isReady } = usePerpsSecurityConfig();
    const credentials = multichainApiWalletCredentials(account);
    const sourceAsset = assetId ? parsePerpsFundingAssetId(assetId) : undefined;
    if (!credentials || !sourceAsset || account.type !== 'multichain') return undefined;

    const { network } = sourceAsset;
    const evm = account.getWalletByChain('evm');
    const wallet =
        network === 'ton'
            ? account.activeTonWallet
            : network === 'btc' || network === 'tron'
            ? account.getWalletByChain(network)
            : evm;
    if (!wallet || !evm) return undefined;

    const source: PerpsOperationSource = {
        network,
        address: wallet.rawAddress,
        addressType: chainKitAddressTypeOfWallet(wallet)
    };
    return { credentials, sourceAsset, source, beneficiary: evm.rawAddress, security, isReady };
};

const unitsOf = (amount: BigNumber, decimals: number): string =>
    amount.shiftedBy(decimals).integerValue(BigNumber.ROUND_DOWN).toFixed(0);

const requoteInterval = (expiresAtMs: number | undefined) =>
    expiresAtMs === undefined ? false : perpsRequoteDelayMs(expiresAtMs, Date.now());

export type PerpsDepositQuoteState =
    | { kind: 'idle' }
    | { kind: 'loading' }
    | { kind: 'ready'; quote: PerpsDepositQuote }
    | { kind: 'refused'; refusal: PerpsDepositRefusal };

/**
 * The quote for the amount being typed, in whole tokens. It follows the
 * amount after a pause in typing and is renewed shortly before it expires.
 * Amounts over the balance are not quoted.
 */
export const usePerpsDepositQuote = (
    source: PerpsDepositSource | undefined,
    amount: BigNumber
): PerpsDepositQuoteState => {
    const parties = usePerpsDepositParties(source?.assetId);
    const quotable = source !== undefined && amount.gt(0) && amount.lte(source.balance);
    const typedUnits = quotable ? unitsOf(amount, source.decimals) : '0';
    const units = useDebouncedValue(typedUnits, QUOTE_DEBOUNCE_MS);
    const enabled = parties?.isReady === true && units !== '0';

    const query = useQuery<PerpsDepositQuote, unknown>(
        [QueryKey.perpsDepositQuote, parties?.credentials.walletId, source?.assetId, units],
        ({ signal }) =>
            quotePerpsDeposit(
                createPerpsApi(parties!.credentials),
                {
                    sourceAssetId: parties!.sourceAsset.raw,
                    sourceAmountUnits: BigInt(units),
                    senderAddress: parties!.source.address,
                    beneficiary: parties!.beneficiary,
                    security: parties!.security
                },
                signal
            ),
        {
            enabled,
            retry: false,
            cacheTime: 0,
            staleTime: 0,
            refetchOnWindowFocus: false,
            refetchInterval: quote => requoteInterval(quote?.expiresAtMs)
        }
    );

    if (typedUnits === '0') return { kind: 'idle' };
    if (!parties) return { kind: 'refused', refusal: { kind: 'failed' } };
    if (!parties.isReady || typedUnits !== units || query.isLoading) return { kind: 'loading' };
    if (query.isError) return { kind: 'refused', refusal: perpsDepositRefusalOf(query.error) };
    return query.data ? { kind: 'ready', quote: query.data } : { kind: 'loading' };
};

/**
 * What MAX fills in. A token goes whole: its fee is paid in the chain's coin.
 * The chain's own coin keeps its network fee back, priced by quoting; where
 * no fee can be priced, GRAM keeps a fixed reserve and other coins go whole,
 * and the amount's own quote then says what stops it. `undefined` while the
 * fee is being priced.
 */
export const usePerpsDepositMaxAmount = (
    source: PerpsDepositSource | undefined
): BigNumber | undefined => {
    const parties = usePerpsDepositParties(source?.assetId);
    const isCoin = parties !== undefined && parties.sourceAsset.tokenAddress === undefined;
    const balance = source?.balance.toFixed();

    const { data, isFetched } = useQuery<string, Error>(
        [QueryKey.perpsDepositLimit, parties?.credentials.walletId, source?.assetId, balance],
        async ({ signal }) => {
            const { decimals } = source!;
            const api = createPerpsApi(parties!.credentials);
            const limit = await perpsDepositCoinLimit(source!.balance, decimals, async amount => {
                try {
                    const quote = await quotePerpsDeposit(
                        api,
                        {
                            sourceAssetId: parties!.sourceAsset.raw,
                            sourceAmountUnits: BigInt(unitsOf(amount, decimals)),
                            senderAddress: parties!.source.address,
                            beneficiary: parties!.beneficiary,
                            security: parties!.security
                        },
                        signal
                    );
                    return quote.quotedNetworkFeeUnits === undefined
                        ? undefined
                        : new BigNumber(quote.quotedNetworkFeeUnits.toString()).shiftedBy(
                              -decimals
                          );
                } catch {
                    return undefined;
                }
            });
            if (limit) return limit.toFixed();
            const reserve = parties!.sourceAsset.network === 'ton' ? TON_UNPRICED_FEE_RESERVE : 0;
            const reserved = source!.balance.minus(reserve);
            return (reserved.gt(0) ? reserved : source!.balance).toFixed();
        },
        {
            enabled: isCoin && parties.isReady && source !== undefined && source.balance.gt(0),
            retry: false,
            staleTime: 60_000,
            refetchOnWindowFocus: false
        }
    );

    if (!source) return undefined;
    if (!isCoin || source.balance.lte(0)) return source.balance;
    if (!isFetched) return undefined;
    return data !== undefined ? new BigNumber(data) : source.balance;
};

const keyRegistrationOf = async (tradingKeyHex: string): Promise<PerpsKeyRegistration> => {
    const kit = await loadChainkit();
    const registration = perpsKeyRegistration(
        kit.Perpetual.Companion.lighterApiKeyIndex,
        // The public key does not depend on the account the key is bound to.
        await perpsTradingPublicKey(tradingKeyHex, 0n)
    );
    if (!registration) throw new Error('The trading key cannot be registered');
    return registration;
};

/**
 * The trading key a first deposit registers on the account it creates.
 * `needed` is false once the account trades with a key already. `ensure`
 * answers the registration, asking for the password when this session has
 * not derived the key yet; it throws when the prompt is closed.
 */
export const usePerpsDepositKeyRegistration = () => {
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const walletId = multichainApiWalletCredentials(account)?.walletId;
    const { data: perpsAccount } = usePerpsAccount();
    const needed = !(perpsAccount?.kind === 'active' && perpsAccount.hasL2Key);

    const ensure = useMutation<PerpsKeyRegistration, unknown, void>(async () => {
        if (!walletId) throw new Error('A multichain wallet is required');
        const tradingKeyHex = await perpsTradingKey({
            walletId,
            mnemonic: async () => {
                const secret = await getAccountSecret(sdk, account.id);
                if (secret.type !== 'mnemonic') {
                    throw new Error('Perps requires a mnemonic account');
                }
                return secret.mnemonic;
            }
        });
        return keyRegistrationOf(tradingKeyHex);
    });

    return { needed, ensure: ensure.mutateAsync, isEnsuring: ensure.isLoading };
};

export type PerpsDepositReviewState =
    | { kind: 'loading' }
    | { kind: 'ready'; review: PerpsDepositReview }
    | { kind: 'refused'; refusal: PerpsDepositRefusal };

/**
 * The quote the confirmation states, with its network fee. It is renewed
 * shortly before it expires, so the one on screen is the one that is paid.
 * `paused` stops the renewal while a payment is being sent. With a
 * `registration` the quote names the trading key, which a first deposit
 * registers; `awaitingRegistration` holds the quote back until it is known.
 */
export const usePerpsDepositReview = (
    source: PerpsDepositSource,
    amount: BigNumber,
    paused: boolean,
    registration: PerpsKeyRegistration | undefined,
    awaitingRegistration = false
): PerpsDepositReviewState => {
    const parties = usePerpsDepositParties(source.assetId);
    const units = unitsOf(amount, source.decimals);

    const query = useQuery<PerpsDepositReview, unknown>(
        [
            QueryKey.perpsDepositReview,
            parties?.credentials.walletId,
            source.assetId,
            units,
            registration?.publicKey
        ],
        ({ signal }) =>
            reviewPerpsDeposit(
                createPerpsApi(parties!.credentials),
                {
                    sourceAssetId: parties!.sourceAsset.raw,
                    sourceAmountUnits: BigInt(units),
                    senderAddress: parties!.source.address,
                    beneficiary: parties!.beneficiary,
                    security: parties!.security,
                    source: parties!.source,
                    registration
                },
                signal
            ),
        {
            enabled: parties?.isReady === true && units !== '0' && !awaitingRegistration,
            retry: false,
            cacheTime: 0,
            staleTime: 0,
            refetchOnWindowFocus: false,
            refetchInterval: review => (paused ? false : requoteInterval(review?.expiresAtMs))
        }
    );

    if (!parties) return { kind: 'refused', refusal: { kind: 'failed' } };
    if (query.data && (paused || !query.isError)) return { kind: 'ready', review: query.data };
    if (query.isError) return { kind: 'refused', refusal: perpsDepositRefusalOf(query.error) };
    return { kind: 'loading' };
};

/**
 * Asks for a fresh review of an amount at once, for a payment that finds its
 * quote lapsed or refused and quotes again in the same tap.
 */
export const usePerpsDepositReviewer = (source: PerpsDepositSource) => {
    const parties = usePerpsDepositParties(source.assetId);
    return (
        amount: BigNumber,
        registration?: PerpsKeyRegistration
    ): Promise<PerpsDepositReview> => {
        if (!parties) return Promise.reject(new Error('A multichain wallet is required'));
        return reviewPerpsDeposit(createPerpsApi(parties.credentials), {
            sourceAssetId: parties.sourceAsset.raw,
            sourceAmountUnits: BigInt(unitsOf(amount, source.decimals)),
            senderAddress: parties.source.address,
            beneficiary: parties.beneficiary,
            security: parties.security,
            source: parties.source,
            registration
        });
    };
};

/**
 * Sends a reviewed deposit: unlocks the seed, binds the wallet's Ethereum
 * address when the service does not hold it yet, then signs and broadcasts.
 */
export const usePayPerpsDeposit = (source: PerpsDepositSource) => {
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const client = useQueryClient();
    const parties = usePerpsDepositParties(source.assetId);

    return useMutation<
        PerpsDepositOutcome,
        unknown,
        {
            review: PerpsDepositReview;
            validateNetworkFee?: (feeUnits: bigint) => void;
            acceptUnknownFee?: boolean;
            shownRequote?: PerpsDepositQuote;
        }
    >(async ({ review, validateNetworkFee, acceptUnknownFee, shownRequote }) => {
        const walletAuthKey = parties?.credentials.walletAuthKey;
        if (!parties || !walletAuthKey) throw new Error('A multichain wallet is required');
        const secret = await getAccountSecret(sdk, account.id);
        if (secret.type !== 'mnemonic') {
            throw new Error('A perps deposit requires a mnemonic account');
        }
        const { walletId } = parties.credentials;
        // The seed is open now: the key is kept for the session, so the first trade asks for nothing.
        await perpsTradingKey({ walletId, mnemonic: async () => secret.mnemonic }).catch(
            () => undefined
        );
        const api = createPerpsApi(parties.credentials);
        const outcome = await payPerpsDeposit({
            api,
            journal: new PerpsFundingJournal(sdk.storage, walletId, PERPS_ENVIRONMENT),
            walletId,
            mnemonic: secret.mnemonic,
            ensureBinding: () =>
                ensurePerpsAccountBound(api, {
                    walletId,
                    walletAuthKey,
                    mnemonic: secret.mnemonic,
                    beneficiary: parties.beneficiary
                }),
            review,
            validateNetworkFee,
            acceptUnknownFee,
            shownRequote,
            sourceSymbol: source.symbol,
            sourceDecimals: source.decimals
        });
        // The seed is open: record its address, so an account that turns active once the
        // deposit lands is checked against it with no further password prompt.
        await recordPerpsOwnerAddress({
            storage: sdk.storage,
            walletId,
            mnemonic: secret.mnemonic
        }).catch(() => undefined);
        // An account that is active already is checked and saved now.
        await ensurePerpsTradingReady({
            api,
            storage: sdk.storage,
            walletId,
            accountState: () => getPerpsAccountState(parties.credentials),
            mnemonic: async () => secret.mnemonic
        }).catch(() => undefined);
        await client.invalidateQueries(
            anyOfKeysParts(
                QueryKey.multichainWalletAssets,
                QueryKey.perpsAccount,
                QueryKey.perpsStoredAccount,
                QueryKey.perpsNeedsActivation,
                QueryKey.perpsDeposits
            )
        );
        return outcome;
    });
};

/**
 * The wallet's deposits that are on their way or have just ended, kept up to
 * date while something is in flight: each pass gives the backend the records
 * it still lacks and reads how it sees the rest. It survives a reload, as the
 * deposits are read from the journal. A credit refreshes the perps account
 * and the wallet's assets.
 */
export const usePerpsDeposits = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    const credentials = multichainApiWalletCredentials(useActiveAccount());
    const walletId = credentials?.walletId;

    const { data } = useQuery<PerpsPendingDeposit[], Error>(
        [QueryKey.perpsDeposits, walletId],
        () =>
            recoverPerpsDeposits({
                api: createPerpsApi(credentials!),
                journal: new PerpsFundingJournal(sdk.storage, walletId!, PERPS_ENVIRONMENT),
                walletId: walletId!
            }),
        {
            enabled: credentials !== undefined,
            retry: false,
            refetchInterval: deposits => (deposits && perpsDepositPollDelayMs(deposits)) ?? false
        }
    );

    const credited = (data ?? [])
        .filter(deposit => deposit.stage === 'credited' && deposit.seenAtMillis === undefined)
        .map(deposit => deposit.operationId)
        .join();
    useEffect(() => {
        if (!credited) return;
        client.invalidateQueries(
            anyOfKeysParts(
                QueryKey.multichainWalletAssets,
                QueryKey.perpsAccount,
                QueryKey.multichainActivity
            )
        );
    }, [credited, client]);

    const markSeen = useCallback(
        async (operationId: string) => {
            if (!walletId) return;
            await markPerpsDepositSeen(
                new PerpsFundingJournal(sdk.storage, walletId, PERPS_ENVIRONMENT),
                operationId
            );
            await client.invalidateQueries([QueryKey.perpsDeposits, walletId]);
        },
        [sdk, client, walletId]
    );

    return { deposits: data ?? [], markSeen };
};
