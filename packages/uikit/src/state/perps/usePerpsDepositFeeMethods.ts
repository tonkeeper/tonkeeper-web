import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import {
    buildTokenAndBatteryMethods,
    EvmFeeKey,
    EvmFeeMethod,
    evmFeeKey
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessFees';
import {
    perpsDepositBatteryRoute,
    perpsDepositFeeOffers,
    perpsDepositRelayCalls,
    resolvePerpsFeeKey
} from '@tonkeeper/core/dist/service/perps/funding/perpsDepositFeeMethod';
import { PerpsDepositReview } from '@tonkeeper/core/dist/service/perps/funding/perpsDepositService';
import {
    readPerpsDepositFeeMethod,
    savePerpsDepositFeeMethod
} from '@tonkeeper/core/dist/service/perps/perpsWalletData';

import { useAppSdk } from '../../hooks/appSdk';
import { QueryKey } from '../../libs/queryKey';
import {
    useBatteryCharges,
    useEvmBatteryAllowed,
    useEvmGaslessEstimates,
    useEvmRelayedChain
} from '../multichain/evm-gasless/useEvmGasless';
import { useMultichainWalletAssets } from '../multichain/useMultichainWalletAssets';
import { useActiveAccount } from '../wallet';
import { usePerpsBatteryFee } from './usePerpsBatteryFee';

const toBigInt = (value: string) => BigInt(value.split('.')[0] || '0');

/** The fee method the active wallet picked last, kept across launches. */
const useSavedPerpsFeeMethod = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    const walletId = multichainApiWalletCredentials(useActiveAccount())?.walletId;
    const key = [QueryKey.perpsDepositFeeMethod, walletId];

    const saved = useQuery(
        key,
        async () => (await readPerpsDepositFeeMethod(sdk.storage, walletId!)) ?? null,
        { enabled: walletId !== undefined, staleTime: Infinity }
    );
    const remember = useMutation(async (method: string) => {
        if (walletId === undefined) return;
        await savePerpsDepositFeeMethod(sdk.storage, walletId, method);
        client.setQueryData(key, method);
    });
    return {
        saved: saved.data ?? undefined,
        isLoading: saved.isLoading && saved.fetchStatus !== 'idle',
        remember: remember.mutate
    };
};

/**
 * The ways to pay the network fee of the deposit on screen: Battery, the
 * source chain's coin and the tokens the relayer takes, priced side by side.
 * A plain EVM payment on a chain the relayer carries has Battery and tokens
 * besides the coin; a jetton from TON and USD₮ from TRON have Battery. The
 * first deposit registers the trading key: from Ethereum the registered
 * payment is delegated and from TRON it has no Battery, so both keep the coin
 * alone; TON and the other EVM chains keep Battery and the token.
 */
export const usePerpsDepositFeeMethods = ({
    review,
    assetId,
    sourceUnits,
    coin,
    firstDeposit,
    enabled,
    authoriseRequest
}: {
    review: PerpsDepositReview | undefined;
    /** The wallet's id of the asset being sent. */
    assetId: string;
    sourceUnits: bigint;
    /** The chain coin's method, priced by the review; the caller owns its balance check. */
    coin: EvmFeeMethod | undefined;
    /** The deposit registers the trading key. */
    firstDeposit: boolean;
    enabled: boolean;
    /** Counts the user's asks to authorise Battery; see usePerpsBatteryFee. */
    authoriseRequest: number;
}) => {
    const quote = review?.quote;
    const coinOnly =
        firstDeposit &&
        (quote?.sourceAsset.network === 'eth' || quote?.sourceAsset.network === 'tron');
    const calls = useMemo(
        () => (quote && !coinOnly ? perpsDepositRelayCalls(quote) : undefined),
        [quote, coinOnly]
    );
    const batteryRoute = useMemo(
        () => (quote && !coinOnly && !calls ? perpsDepositBatteryRoute(quote) : undefined),
        [quote, coinOnly, calls]
    );
    const nonEvmBattery = usePerpsBatteryFee({
        route: batteryRoute,
        quoteId: quote?.quoteId,
        expiresAtMs: quote?.expiresAtMs,
        enabled,
        authoriseRequest
    });
    const chain = useEvmRelayedChain(assetId);
    const relayed = enabled && !!calls && chain.relayed === true;
    const batteryAllowed = useEvmBatteryAllowed('swap');
    const batteryCharges = useBatteryCharges();
    const { data: assetsData } = useMultichainWalletAssets();
    const estimates = useEvmGaslessEstimates({ calls, enabled: relayed });
    const { saved, isLoading: savedLoading, remember } = useSavedPerpsFeeMethod();

    const held = useMemo(
        () =>
            (assetsData?.assets ?? []).map(asset => ({
                assetId: asset.assetId,
                balance: toBigInt(asset.balance),
                symbol: asset.symbol,
                decimals: asset.decimals
            })),
        [assetsData]
    );

    const relayedMethods = useMemo(
        () =>
            relayed
                ? buildTokenAndBatteryMethods({
                      estimates: (estimates.data ?? []).filter(e => !e.isBattery || batteryAllowed),
                      held,
                      sentAssetId: assetId,
                      sentAmount: sourceUnits,
                      batteryCharges
                  })
                : [],
        [relayed, estimates.data, batteryAllowed, held, assetId, sourceUnits, batteryCharges]
    );
    const methods = useMemo(
        () => [
            ...relayedMethods.filter(method => method.kind === 'battery'),
            ...(nonEvmBattery.method ? [nonEvmBattery.method] : []),
            ...(coin ? [coin] : []),
            ...relayedMethods.filter(method => method.kind === 'token')
        ],
        [relayedMethods, nonEvmBattery.method, coin]
    );

    const pending =
        enabled &&
        ((!!calls &&
            (chain.relayed === undefined || (relayed && estimates.isLoading) || savedLoading)) ||
            (!!batteryRoute && (nonEvmBattery.pending || savedLoading)));
    const selectedKey = pending ? undefined : resolvePerpsFeeKey(saved, methods);
    const selected = methods.find(method => evmFeeKey(method) === selectedKey);
    const select = useCallback((key: EvmFeeKey) => remember(key), [remember]);
    const offers = useMemo(() => perpsDepositFeeOffers(methods), [methods]);

    return {
        calls,
        methods,
        selected,
        selectedKey,
        select,
        pending,
        batteryNeedsAuth: nonEvmBattery.needsAuth,
        offers,
        refetch: () => {
            void estimates.refetch();
            nonEvmBattery.refetch();
        }
    };
};
