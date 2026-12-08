import { FC, Fragment, ReactNode } from 'react';

import { useTranslation } from '../../../../../hooks/translation';
import { cn } from '../../../../../libs/css';
import { PerpsConfirmRow, PerpsConfirmView } from '../PerpsConfirmView';

export interface PerpsTradeConfirmTrigger {
    /** Pre-formatted, such as `TP 68.1K`. */
    text: string;
    /** The current price has passed it, or it is past the liquidation price. */
    stale?: boolean;
}

const AutoCloseValue: FC<{
    takeProfit?: PerpsTradeConfirmTrigger;
    stopLoss?: PerpsTradeConfirmTrigger;
}> = ({ takeProfit, stopLoss }) => {
    const triggers = [takeProfit, stopLoss].filter(
        (trigger): trigger is PerpsTradeConfirmTrigger => trigger !== undefined
    );
    return (
        <span>
            {triggers.map((trigger, index) => (
                <Fragment key={trigger.text}>
                    {index > 0 && <span className="text-textTertiary"> / </span>}
                    <span className={cn('whitespace-nowrap', trigger.stale && 'text-accentRed')}>
                        {trigger.text}
                    </span>
                </Fragment>
            ))}
        </span>
    );
};

export interface PerpsTradeConfirmViewProps {
    side: 'long' | 'short';
    /** The market's base asset, such as `BTC`. */
    symbol: string;
    image?: string;
    /** Everything below is pre-formatted; unset while the order is being priced. */
    youPay?: string;
    entryPrice?: string;
    leverage: string;
    /** `null` when the venue gives no liquidation price for this order. */
    liquidationPrice?: string | null;
    size?: string;
    /** The size in the base asset, under the size in dollars. */
    sizeInBase?: string;
    fee?: { value: string; hint?: string };
    /** The triggers set; the row is left out without any. */
    autoClose?: { takeProfit?: PerpsTradeConfirmTrigger; stopLoss?: PerpsTradeConfirmTrigger };
    onChangeAutoClose?: () => void;
    error?: string;
    /** The confirm button, or the settled done row. */
    action: ReactNode;
}

/**
 * The body of the confirmation of an order that opens a position: the market,
 * then what is paid, the price, the leverage, where it is liquidated, the
 * size, the fee and the Auto Close triggers, red where the price has made
 * one invalid. Every value is a prop.
 */
export const PerpsTradeConfirmView: FC<PerpsTradeConfirmViewProps> = ({
    side,
    symbol,
    image,
    youPay,
    entryPrice,
    leverage,
    liquidationPrice,
    size,
    sizeInBase,
    fee,
    autoClose,
    onChangeAutoClose,
    error,
    action
}) => {
    const { t } = useTranslation();
    const rows: PerpsConfirmRow[] = [
        { label: t('perps_confirm_you_pay'), value: youPay },
        { label: t('perps_confirm_entry_price'), value: entryPrice },
        { label: t('perps_open_leverage'), value: leverage },
        {
            label: t('perps_confirm_liquidation'),
            value: liquidationPrice === null ? t('perps_confirm_unavailable') : liquidationPrice
        },
        { label: t('perps_confirm_size'), value: size, sub: sizeInBase && `≈ ${sizeInBase}` },
        { label: t('perps_confirm_fee'), value: fee?.value, hint: fee?.hint },
        ...(autoClose?.takeProfit || autoClose?.stopLoss
            ? [
                  {
                      label: t('perps_open_auto_close'),
                      value: (
                          <AutoCloseValue
                              takeProfit={autoClose.takeProfit}
                              stopLoss={autoClose.stopLoss}
                          />
                      ),
                      onClick: onChangeAutoClose ?? (() => undefined)
                  }
              ]
            : [])
    ];

    return (
        <PerpsConfirmView
            image={image}
            title={t(side === 'long' ? 'perps_confirm_open_long' : 'perps_confirm_open_short', {
                symbol
            })}
            rows={rows}
            error={error}
            action={action}
        />
    );
};
