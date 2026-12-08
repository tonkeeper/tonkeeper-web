import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { perpsAvailableBalance, usePerpsAccount } from '../../../../../state/perps/usePerpsAccount';
import { usePerpsDepositSources } from '../../../../../state/perps/usePerpsDeposit';
import { PerpsDepositFlow } from '../deposit/PerpsDepositFlow';
import { perpsTradingErrorText } from '../open/perpsTradingErrorText';
import { PerpsOpenFormScreen } from '../open/PerpsOpenFormScreen';
import { usePerpsChangeLimits } from './usePerpsChangeLimits';
import { PerpsAddReduceSheet, PerpsSizeChangeDirection } from './PerpsAddReduceSheet';
import { PerpsMarginConfirmScreen } from './PerpsMarginConfirmScreen';
import { PerpsMarginDetails } from './PerpsMarginDetails';

/**
 * Adjust Margin on an open position: whether to add or to reduce, the amount,
 * and the confirmation. The size stays as it is; what moves is the
 * liquidation price, which the venue prices.
 */
export const PerpsMarginFlow: FC<{
    isOpen: boolean;
    onClose: () => void;
    position: PerpsPositionSummary;
    details: PerpsMarketDetails;
    /** The mark price, live or from the market snapshot; unset until one is known. */
    price: BigNumber | undefined;
}> = ({ isOpen, onClose, position, details, price }) => {
    const { t } = useTranslation();
    const { data: account } = usePerpsAccount();
    // Loaded ahead, so Deposit replaces this sheet at once instead of after a blank moment.
    usePerpsDepositSources();
    const [direction, setDirection] = useState<PerpsSizeChangeDirection>();
    /** The amount under review; unset while the form is in front. */
    const [amount, setAmount] = useState<BigNumber>();
    const [depositOpen, setDepositOpen] = useState(false);
    const [immediateRisk, setImmediateRisk] = useState(false);

    const { market } = details;
    const symbol = market.symbol;
    const limits = usePerpsChangeLimits({
        kind: 'margin',
        direction,
        marketId: details.market.marketIndex,
        available:
            direction === 'add' ? perpsAvailableBalance(account) : new BigNumber(position.marginUsd)
    });

    if (depositOpen) {
        return (
            <PerpsDepositFlow
                isOpen={isOpen}
                onClose={() => setDepositOpen(false)}
                source="add_margin"
            />
        );
    }

    if (!direction) {
        return (
            <PerpsAddReduceSheet
                isOpen={isOpen}
                onClose={onClose}
                title={t('perps_margin_title')}
                add={{
                    title: t('perps_margin_add'),
                    description: t('perps_margin_add_description')
                }}
                reduce={{
                    title: t('perps_margin_reduce'),
                    description: t('perps_margin_reduce_description')
                }}
                onSelect={setDirection}
            />
        );
    }

    const isAdd = direction === 'add';

    return (
        <>
            <PerpsOpenFormScreen
                isOpen={isOpen}
                onClose={onClose}
                side={position.side}
                symbol={symbol}
                sizeDecimals={market.sizeDecimals}
                price={price}
                available={limits.available}
                leverage={position.leverage ?? 1}
                minimumMargin={limits.minimum}
                title={t(isAdd ? 'perps_margin_add' : 'perps_margin_reduce')}
                withoutOrderType
                details={typed => (
                    <PerpsMarginDetails
                        marketId={market.marketIndex}
                        direction={direction}
                        position={position}
                        amount={typed}
                        minimum={limits.minimum}
                        onImmediateRisk={setImmediateRisk}
                    />
                )}
                warning={immediateRisk ? t('perps_error_immediate_liquidation_risk') : undefined}
                exceedsText={
                    !isAdd && limits.available
                        ? t('perps_margin_max_reduce', {
                              amount: formatPerpsUsd(limits.available)
                          })
                        : undefined
                }
                availableError={
                    !isAdd && limits.error
                        ? perpsTradingErrorText(limits.error.kind, t, t('perps_error_generic'))
                        : undefined
                }
                onDeposit={isAdd ? () => setDepositOpen(true) : undefined}
                onReview={setAmount}
            />
            {amount && (
                <PerpsMarginConfirmScreen
                    isOpen={isOpen}
                    onClose={onClose}
                    onBack={() => setAmount(undefined)}
                    direction={direction}
                    amount={amount}
                    position={position}
                    details={details}
                />
            )}
        </>
    );
};
