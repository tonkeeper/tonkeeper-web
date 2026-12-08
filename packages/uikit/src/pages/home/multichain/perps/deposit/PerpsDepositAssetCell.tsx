import { FC, ReactNode } from 'react';
import BigNumber from 'bignumber.js';

import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';

import { useAppContext } from '../../../../../hooks/appContext';
import { formatFiatCurrency } from '../../../../../hooks/balance';
import { TokenCell, TokenCellIcon } from '../../TokenCell';

/** An asset the deposit can be paid with, in display units. */
export interface PerpsDepositAsset {
    assetId: string;
    symbol: string;
    decimals: number;
    image?: string;
    balance: BigNumber;
    /** Fiat price of one token. */
    price?: BigNumber;
}

/** Ticker over `2 345 GRAM · $3 456`, with a trailing control. */
export const PerpsDepositAssetCell: FC<{
    asset: PerpsDepositAsset;
    accessory?: ReactNode;
    onClick?: () => void;
    className?: string;
}> = ({ asset, accessory, onClick, className }) => {
    const { fiat } = useAppContext();
    const balance = `${formatAmount(asset.balance)} ${asset.symbol}`;

    return (
        <TokenCell
            onClick={onClick}
            className={className}
            icon={<TokenCellIcon assetId={asset.assetId} image={asset.image} />}
            title={asset.symbol}
            subtitle={
                asset.price
                    ? `${balance} · ${formatFiatCurrency(
                          fiat,
                          asset.balance.multipliedBy(asset.price)
                      )}`
                    : balance
            }
            accessory={accessory}
        />
    );
};
