import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { PERPS_USDC_ETHEREUM_ASSET_ID } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';

import { useNavigate } from '../../../../../hooks/router/useNavigate';
import { useTranslation } from '../../../../../hooks/translation';
import { useToast } from '../../../../../hooks/useNotification';
import { multichainHistoryPerpsPath } from '../../../../../libs/routes';
import { perpsAvailableBalance, usePerpsAccount } from '../../../../../state/perps/usePerpsAccount';
import { usePerpsWithdrawDestinations } from '../../../../../state/perps/usePerpsWithdraw';
import { PerpsDepositAssetSheet } from '../deposit/PerpsDepositAssetSheet';
import { PerpsWithdrawAmountScreen } from './PerpsWithdrawAmountScreen';
import { PerpsWithdrawConfirmScreen } from './PerpsWithdrawConfirmScreen';
import { PERPS_MINIMUM_WITHDRAWAL_USD } from './perpsWithdrawText';

const MINIMUM_WITHDRAWAL_USD = new BigNumber(PERPS_MINIMUM_WITHDRAWAL_USD);

/**
 * Withdraw from the perps account: the amount in dollars and the wallet asset
 * it is paid out in, then the confirmation. The payout assets are a fixed list,
 * held or not, USDC on Ethereum first picked. Once the
 * withdrawal is out the flow closes onto the perps history, with a word that
 * its arrival is reported.
 */
export const PerpsWithdrawFlow: FC<{ isOpen: boolean; onClose: () => void }> = ({
    isOpen,
    onClose
}) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const toast = useToast();
    const { data: account } = usePerpsAccount();
    const destinations = usePerpsWithdrawDestinations();
    const assets = destinations.assets;
    const [selectedId, setSelectedId] = useState<string>();
    const [choosing, setChoosing] = useState(false);
    /** The amount under review; unset while the amount screen is in front. */
    const [amount, setAmount] = useState<BigNumber>();

    const asset = destinations.isLoading
        ? undefined
        : assets.find(a => a.assetId === (selectedId ?? PERPS_USDC_ETHEREUM_ASSET_ID)) ?? assets[0];
    if (!asset) return null;

    const available = perpsAvailableBalance(account);

    return (
        <>
            <PerpsWithdrawAmountScreen
                isOpen={isOpen}
                onClose={onClose}
                available={available}
                minimum={MINIMUM_WITHDRAWAL_USD}
                asset={asset}
                onChooseAsset={() => setChoosing(true)}
                onReview={setAmount}
            />
            <PerpsDepositAssetSheet
                isOpen={isOpen && choosing}
                onClose={() => setChoosing(false)}
                assets={assets}
                selectedAssetId={asset.assetId}
                withoutConversionNote
                onSelect={next => {
                    setSelectedId(next.assetId);
                    setChoosing(false);
                }}
            />
            {/* Over the amount screen, which stays put: Review and Back move one card, not two. */}
            {amount && (
                <PerpsWithdrawConfirmScreen
                    isOpen={isOpen}
                    onClose={onClose}
                    onBack={() => setAmount(undefined)}
                    onSent={outcome => {
                        onClose();
                        navigate(multichainHistoryPerpsPath());
                        toast(
                            t(
                                outcome === 'sent'
                                    ? 'perps_withdraw_sent_notice'
                                    : 'perps_withdraw_check_history'
                            )
                        );
                    }}
                    asset={asset}
                    amount={amount}
                />
            )}
        </>
    );
};
