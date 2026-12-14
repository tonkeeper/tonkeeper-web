import { FC, useMemo, useState } from 'react';
import BigNumber from 'bignumber.js';

import {
    perpsAmountClosedState,
    PerpsDepositSourceScreen
} from '@tonkeeper/core/dist/analytics/perps';
import { MultichainWalletAsset } from '@tonkeeper/core/dist/service/multichainWalletService';
import { PerpsKeyRegistration } from '@tonkeeper/core/dist/service/perps/funding/perpsKeyRegistration';
import { PERPS_USDC_DECIMALS } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAmount';
import {
    parsePerpsFundingAssetId,
    PERPS_USDC_ETHEREUM_ASSET_ID
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useLeaveForAddFunds } from '../../../../../components/transfer/multichain/SendConfirmShell';
import {
    perpsDollarPrice,
    usePerpsDepositAmountReports,
    usePerpsDepositClosedReport
} from '../../../../../hooks/analytics/perps';
import { useTranslation } from '../../../../../hooks/translation';
import { useUserFiat } from '../../../../../state/fiat';
import { useMultichainWalletAssets } from '../../../../../state/multichain/useMultichainWalletAssets';
import {
    usePerpsDepositKeyRegistration,
    PerpsDepositQuoteState,
    usePerpsDepositSources,
    usePerpsDepositMaxAmount,
    usePerpsDepositQuote
} from '../../../../../state/perps/usePerpsDeposit';
import { usePerpsRegionRestricted } from '../../../../../state/perps/usePerpsEnabled';
import { useLeaveForPerpsRegionSheet } from '../../../../../state/perps/perpsRegionSheet';
import { PerpsDepositAmountScreen } from './PerpsDepositAmountScreen';
import { PerpsDepositAsset } from './PerpsDepositAssetCell';
import { PerpsDepositAssetSheet } from './PerpsDepositAssetSheet';
import { PerpsDepositConfirmScreen } from './PerpsDepositConfirmScreen';
import { PerpsDepositQuoteView } from './PerpsDepositQuoteSummary';
import { perpsDepositRefusalText } from './perpsDepositText';

const depositAsset = (asset: MultichainWalletAsset): PerpsDepositAsset => ({
    assetId: asset.assetId,
    symbol: asset.symbol,
    decimals: asset.decimals,
    image: asset.image,
    balance: new BigNumber(asset.balance).shiftedBy(-asset.decimals),
    price: asset.price
});

const fiatValue = (asset: PerpsDepositAsset) =>
    asset.price ? asset.balance.multipliedBy(asset.price) : new BigNumber(0);

const DUST_VALUE = 0.01;

/**
 * A source worth offering: a balance above dust, as the native apps list
 * them. The gateway's USDC stays even when empty, so an empty wallet still
 * has a row that leads to Add funds; a balance without a price is not judged.
 */
const isListable = (asset: MultichainWalletAsset): boolean => {
    if (asset.assetId.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID) return true;
    const balance = new BigNumber(asset.balance).shiftedBy(-asset.decimals);
    if (!balance.gt(0)) return false;
    return !asset.price || balance.times(asset.price).gt(DUST_VALUE);
};

const quoteView = (state: PerpsDepositQuoteState): PerpsDepositQuoteView => {
    if (state.kind === 'loading') return { kind: 'loading' };
    if (state.kind === 'ready') {
        const { depositAmountUnits, providerFees } = state.quote;
        const fees = providerFees?.destinationGasUsd.plus(providerFees.providerUsd);
        return {
            kind: 'ready',
            toAccount: formatPerpsUsd(
                new BigNumber(depositAmountUnits.toString()).shiftedBy(-PERPS_USDC_DECIMALS)
            ),
            fees: fees?.gt(0) ? formatPerpsUsd(fees) : undefined
        };
    }
    // A refusal the balance line names needs no second message under the asset.
    const unnamed =
        state.kind === 'refused' &&
        (state.refusal.kind === 'failed' || state.refusal.kind === 'expired');
    return { kind: unnamed ? 'unavailable' : 'idle' };
};

/**
 * Deposit to the perps account: the amount and the asset to pay with, then
 * the confirmation. The assets are the ones the backend lists for a deposit
 * that the wallet holds above dust, hidden ones too, as the apps show them;
 * the largest holding comes first and is the one the flow opens on.
 */
export const PerpsDepositFlow: FC<{
    isOpen: boolean;
    onClose: () => void;
    /** Where the flow was opened from. */
    source: PerpsDepositSourceScreen;
}> = ({ isOpen, onClose, source }) => {
    const { t } = useTranslation();
    const { data } = useMultichainWalletAssets();
    const depositSources = usePerpsDepositSources();
    const assets = useMemo(() => {
        const walletAssets = data?.assets ?? [];
        // The wallet's own rows stand in when the listing failed.
        const listed = (depositSources.assets ?? walletAssets).filter(isListable);
        // The gateway takes USDC on Ethereum directly, so it is offered even when the listing leaves it out.
        const gatewayUsdc = listed.some(
            asset => asset.assetId.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID
        )
            ? undefined
            : walletAssets.find(
                  asset => asset.assetId.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID
              );
        return [...(gatewayUsdc ? [gatewayUsdc] : []), ...listed]
            .filter(asset => parsePerpsFundingAssetId(asset.assetId) !== undefined)
            .map(depositAsset)
            .sort((a, b) => fiatValue(b).comparedTo(fiatValue(a)));
    }, [data?.assets, depositSources.assets]);
    const [selectedId, setSelectedId] = useState<string>();
    const [choosing, setChoosing] = useState(false);
    const [amount, setAmount] = useState(() => new BigNumber(0));
    const [confirming, setConfirming] = useState<BigNumber>();
    const [registration, setRegistration] = useState<PerpsKeyRegistration>();
    const [awaitingRegistration, setAwaitingRegistration] = useState(false);
    const keyRegistration = usePerpsDepositKeyRegistration();
    const leaveForAddFunds = useLeaveForAddFunds(onClose);

    const asset = depositSources.isLoading
        ? undefined
        : assets.find(a => a.assetId === selectedId) ?? assets[0];
    const quote = usePerpsDepositQuote(asset, amount);
    const maxAmount = usePerpsDepositMaxAmount(asset);
    const regionRestricted = usePerpsRegionRestricted();
    const fiat = useUserFiat();
    const dollarPrice = perpsDollarPrice(fiat, assets);
    const reports = usePerpsDepositAmountReports({
        assets,
        listing: depositSources.isFetching
            ? 'loading'
            : depositSources.assets && !depositSources.isError
            ? 'loaded'
            : 'failed',
        asset,
        amount,
        quote,
        source
    });
    const reportClosed = usePerpsDepositClosedReport('amount', asset?.assetId ?? '');
    useLeaveForPerpsRegionSheet(
        regionRestricted
            ? { source: 'config', flow: 'deposit' }
            : quote.kind === 'refused' && quote.refusal.kind === 'regionRestricted'
            ? { source: 'backend', flow: 'deposit' }
            : undefined,
        onClose
    );
    if (!asset) return null;

    const amountError = (typed: BigNumber) => {
        if (typed.gt(asset.balance)) return t('staking_insufficient_balance');
        return quote.kind === 'refused' ? perpsDepositRefusalText(quote.refusal, t) : undefined;
    };

    const closeUnpaid = () => {
        void reportClosed(
            perpsAmountClosedState(
                amount.gt(0),
                amountError(amount) !== undefined,
                quote.kind === 'ready'
            )
        );
        onClose();
    };

    // A first deposit registers the trading key, so the quote has to name it:
    // the password is asked when this session has not derived the key. The
    // confirmation opens at once and waits under the prompt, so deriving the
    // key after the password shows its loading state. Closing the prompt goes
    // back to the amount screen.
    const onReview = async (reviewed: BigNumber) => {
        void reports.continueClicked(asset, reviewed);
        setConfirming(reviewed);
        if (!keyRegistration.needed || registration) return;
        setAwaitingRegistration(true);
        try {
            setRegistration(await keyRegistration.ensure());
        } catch {
            setConfirming(undefined);
        } finally {
            setAwaitingRegistration(false);
        }
    };

    return (
        <>
            <PerpsDepositAmountScreen
                key={asset.assetId}
                isOpen={isOpen}
                onClose={closeUnpaid}
                asset={asset}
                initialAmount={
                    amount.gt(0)
                        ? amount.decimalPlaces(asset.decimals, BigNumber.ROUND_DOWN).toFixed()
                        : undefined
                }
                maxAmount={maxAmount}
                getAmountError={amountError}
                quote={quoteView(quote)}
                onAmountChange={setAmount}
                onChooseAsset={() => setChoosing(true)}
                onAddFunds={() => leaveForAddFunds(asset.assetId)}
                onReview={onReview}
            />
            <PerpsDepositAssetSheet
                isOpen={isOpen && choosing}
                onClose={() => setChoosing(false)}
                assets={assets}
                selectedAssetId={asset.assetId}
                onSelect={next => {
                    setSelectedId(next.assetId);
                    setAmount(new BigNumber(0));
                    setChoosing(false);
                }}
            />
            {/* Over the amount screen, which stays put: Review and Back move one card, not two. */}
            {confirming && (
                <PerpsDepositConfirmScreen
                    isOpen={isOpen}
                    onClose={onClose}
                    onBack={() => setConfirming(undefined)}
                    onDone={onClose}
                    asset={asset}
                    amount={confirming}
                    registration={registration}
                    awaitingRegistration={awaitingRegistration}
                    source={source}
                    dollarPrice={dollarPrice}
                />
            )}
        </>
    );
};
