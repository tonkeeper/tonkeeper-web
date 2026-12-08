import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { perpsAvailableBalance, usePerpsAccount } from '../../../../../state/perps/usePerpsAccount';
import { usePerpsDepositSources } from '../../../../../state/perps/usePerpsDeposit';
import { PerpsDepositFlow } from '../deposit/PerpsDepositFlow';
import { PerpsOpenFormScreen } from '../open/PerpsOpenFormScreen';
import { usePerpsChangeLimits } from './usePerpsChangeLimits';
import { PerpsAddReduceSheet, PerpsSizeChangeDirection } from './PerpsAddReduceSheet';
import { PerpsCashOutScreen } from './PerpsCashOutScreen';
import { PerpsSizeChangeConfirmScreen } from './PerpsSizeChangeConfirmScreen';

/**
 * What can be done to an open position from its market page. Cash Out goes
 * straight to its confirmation, which closes the position; Edit asks whether to add or to reduce, takes
 * the amount on the Open form's layout and then confirms the change.
 */
export const PerpsPositionFlow: FC<{
    isOpen: boolean;
    onClose: () => void;
    action: 'edit' | 'cashOut';
    position: PerpsPositionSummary;
    details: PerpsMarketDetails;
    /** The mark price, live or from the market snapshot; unset until one is known. */
    price: BigNumber | undefined;
}> = ({ isOpen, onClose, action, position, details, price }) => {
    const { t } = useTranslation();
    const { data: account } = usePerpsAccount();
    // Loaded ahead, so Deposit replaces this sheet at once instead of after a blank moment.
    usePerpsDepositSources();
    const [direction, setDirection] = useState<PerpsSizeChangeDirection>();
    /** The amount under review; unset while the form is in front. */
    const [amount, setAmount] = useState<BigNumber>();
    const [depositOpen, setDepositOpen] = useState(false);

    const { market } = details;
    const symbol = market.symbol;
    const isLong = position.side === 'long';
    const leverage = position.leverage ?? 1;
    const notional = new BigNumber(position.notionalUsd);
    const limits = usePerpsChangeLimits({
        kind: 'size',
        direction,
        marketId: details.market.marketIndex,
        available:
            direction === 'add' ? perpsAvailableBalance(account) : new BigNumber(position.equityUsd)
    });

    if (depositOpen) {
        return (
            <PerpsDepositFlow
                isOpen={isOpen}
                onClose={() => setDepositOpen(false)}
                source="add_to_position"
            />
        );
    }

    if (action === 'cashOut') {
        return (
            <PerpsCashOutScreen
                isOpen={isOpen}
                onClose={onClose}
                position={position}
                details={details}
            />
        );
    }

    if (!direction) {
        return (
            <PerpsAddReduceSheet
                isOpen={isOpen}
                onClose={onClose}
                title={t('perps_edit_position_title')}
                add={{
                    title: t('perps_edit_position_add'),
                    description: t('perps_edit_position_add_description', {
                        side: t(isLong ? 'perps_long' : 'perps_short').toLowerCase()
                    })
                }}
                reduce={{
                    title: t('perps_edit_position_reduce'),
                    description: t('perps_edit_position_reduce_description')
                }}
                onSelect={setDirection}
            />
        );
    }

    const isAdd = direction === 'add';
    const title = t(
        isAdd
            ? isLong
                ? 'perps_edit_add_title_long'
                : 'perps_edit_add_title_short'
            : isLong
            ? 'perps_edit_reduce_title_long'
            : 'perps_edit_reduce_title_short',
        { symbol }
    );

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
                leverage={leverage}
                minimumMargin={limits.minimum}
                title={title}
                withoutOrderType
                sizeChange={
                    isAdd
                        ? { fromUsd: notional, direction }
                        : {
                              fromUsd: notional,
                              direction,
                              closingUsd:
                                  limits.allocatedMargin ?? new BigNumber(position.marginUsd),
                              baseSize: new BigNumber(position.baseSize),
                              baseStep: market.stepSize
                                  ? new BigNumber(market.stepSize)
                                  : new BigNumber(1).shiftedBy(-market.sizeDecimals)
                          }
                }
                onDeposit={isAdd ? () => setDepositOpen(true) : undefined}
                onReview={setAmount}
            />
            {amount && (
                <PerpsSizeChangeConfirmScreen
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
