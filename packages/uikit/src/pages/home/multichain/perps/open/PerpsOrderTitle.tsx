import { FC } from 'react';
import BigNumber from 'bignumber.js';

import { formatPerpsPrice } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useTranslation } from '../../../../../hooks/translation';
import IcSwitch16 from '../../../../../icons/components/IcSwitch16';

export type PerpsOrderType = 'market' | 'limit';

/** A sheet title over the price the order opens at and the switch of its type. */
export const PerpsOrderTitle: FC<{
    title: string;
    /** In USD; unset until one is known. */
    price: BigNumber | undefined;
    /** Whether `price` is the market's current one or the order's own limit price. */
    priceKind?: 'current' | 'order';
    orderType?: PerpsOrderType;
    /** Leaves the caption with the price alone, where the order's type cannot change. */
    withoutOrderType?: boolean;
    onChangePrice?: () => void;
    onChangeOrderType?: () => void;
}> = ({
    title,
    price,
    priceKind = 'current',
    orderType = 'market',
    withoutOrderType,
    onChangePrice,
    onChangeOrderType
}) => {
    const { t } = useTranslation();
    const priceText = `${t(
        priceKind === 'order' ? 'perps_order_price' : 'perps_open_current_price'
    )}${price ? ` ${formatPerpsPrice(price)}` : ''}`;

    return (
        <span className="flex flex-col items-center">
            <span>{title}</span>
            {/*
              The caption also takes the gaps beside the title, which the modal keeps
              free on both sides for its close button, so `· Market` fits on one line.
              Still too long, it wraps before the switch, never inside the price.
            */}
            <span className="-mx-4 flex flex-wrap items-center justify-center text-body2 text-textSecondary">
                <span className="whitespace-nowrap">
                    {onChangePrice ? (
                        <button type="button" onClick={onChangePrice} className="cursor-pointer">
                            {priceText}
                        </button>
                    ) : (
                        priceText
                    )}
                    {!withoutOrderType && ' ·'}
                </span>
                {!withoutOrderType && (
                    <button
                        type="button"
                        onClick={onChangeOrderType}
                        className="ml-1 inline-flex cursor-pointer items-center gap-0.5 whitespace-nowrap text-textAccent"
                    >
                        {t(
                            orderType === 'limit'
                                ? 'perps_order_type_limit'
                                : 'perps_order_type_market'
                        )}
                        <IcSwitch16 className="size-3" />
                    </button>
                )}
            </span>
        </span>
    );
};
