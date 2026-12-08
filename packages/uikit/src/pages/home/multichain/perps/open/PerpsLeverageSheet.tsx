import { FC, useEffect, useState } from 'react';

import { formatPerpsLeverage } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useTranslation } from '../../../../../hooks/translation';
import { useIsFullWidthMode } from '../../../../../hooks/useIsFullWidthMode';
import { Button } from '../../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../../primitives/Modal';
import { MultichainDetailCell } from '../../MultichainDetailCell';
import { PerpsPendingValue } from '../PerpsConfirmView';
import { PerpsHintedLabel } from '../PerpsHintedLabel';
import { PerpsLeverageInput } from './PerpsLeverageInput';
import { PerpsLeverageRuler } from './PerpsLeverageRuler';

/**
 * Picks the leverage of a position being opened, from 1x to the market's
 * maximum. Nothing changes until Apply. Mount it when it opens, so that it
 * starts from the leverage the form holds.
 */
export const PerpsLeverageSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    leverage: number;
    maxLeverage: number;
    /**
     * The price the position is liquidated at with the leverage shown,
     * pre-formatted; `null` when there is none, unset while it is priced.
     */
    liquidationPrice?: string | null;
    /** The leverage shown, so the owner can price its liquidation. */
    onLeverageChange?: (leverage: number) => void;
    onApply: (leverage: number) => void;
}> = ({ isOpen, onClose, leverage, maxLeverage, liquidationPrice, onLeverageChange, onApply }) => {
    const { t } = useTranslation();
    // Typing is for a keyboard; on a phone it would only raise the on-screen one over the ruler.
    const desktop = useIsFullWidthMode();
    const [value, setValue] = useState(leverage);
    useEffect(() => {
        onLeverageChange?.(value);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);
    const title = t('perps_open_leverage');

    return (
        <Modal isOpen={isOpen} onClose={onClose} topBarTitle={title} variant="content">
            <div className="flex flex-col pb-4">
                <div className="flex h-[182px] flex-col justify-between overflow-hidden rounded-medium bg-backgroundContent pt-[19px]">
                    <div className="flex items-center justify-between px-5">
                        <Button variant="tertiary" size="small" onClick={() => setValue(1)}>
                            {t('perps_open_min')}
                        </Button>
                        {desktop ? (
                            <PerpsLeverageInput
                                value={value}
                                min={1}
                                max={maxLeverage}
                                onChange={setValue}
                                label={title}
                            />
                        ) : (
                            <span className="text-num1 text-textPrimary">
                                {formatPerpsLeverage(value)}
                            </span>
                        )}
                        <Button
                            variant="tertiary"
                            size="small"
                            onClick={() => setValue(maxLeverage)}
                        >
                            {t('staking_max')}
                        </Button>
                    </div>
                    <div className="pb-4">
                        <PerpsLeverageRuler
                            value={value}
                            min={1}
                            max={maxLeverage}
                            onChange={setValue}
                            label={title}
                        />
                    </div>
                </div>

                <div className="mt-6 overflow-hidden rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                    <MultichainDetailCell
                        label={
                            <PerpsHintedLabel
                                label={t('perps_open_liquidation_price')}
                                hint={t('perps_position_liquidation_hint')}
                            />
                        }
                        value={
                            liquidationPrice === undefined ? (
                                <PerpsPendingValue />
                            ) : (
                                liquidationPrice ?? '—'
                            )
                        }
                        last
                    />
                </div>
                <p className="pt-3 text-body2 text-textSecondary">
                    {t('perps_open_leverage_risk')}
                </p>
            </div>

            <ModalFooterPortal>
                <ModalFooter>
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        onClick={() => onApply(value)}
                    >
                        {t('perps_open_apply')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
