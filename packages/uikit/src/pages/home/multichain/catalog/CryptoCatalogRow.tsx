import { FC } from 'react';

import { formatPerpsLeverage } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { perpsMarketIdFromAssetId } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { TradingMarketAsset } from '@tonkeeper/core/dist/service/tradingService';

import { ChainChip } from '../../../../primitives';
import { useAppContext } from '../../../../hooks/appContext';
import { formatFiatCurrency } from '../../../../hooks/balance';
import { perpsMarketPath } from '../../../../libs/routes';
import { AssetViewSource } from '../../../../hooks/analytics/asset-view';
import { useOpenPerps } from '../../../../state/perps/perpsEntry';
import { useOpenAssetPage } from '../asset/useOpenAssetPage';
import {
    diffColorClass,
    formatPercentChange,
    isNativeRow,
    networkLabel,
    parseAssetIdHead
} from '../multichain-utils';
import {
    TokenCell,
    TokenCellIcon,
    TokenTrustedBadge,
    TokenVerificationWarning
} from '../TokenCell';
import { TokenImage } from '../TokenImage';

function parsePriceNumber(price: string | undefined): number | undefined {
    if (price === undefined || price === null) return undefined;
    const parsed = Number(price);
    return Number.isFinite(parsed) ? parsed : undefined;
}

/** A perp market is marked by its leverage tag only and opens its Perps market page. */
export const CryptoCatalogRow: FC<{
    asset: TradingMarketAsset;
    onSelect?: () => void;
    /** The catalog body is hosted both on the wallet screen and in the Trade tab. */
    assetViewSource?: AssetViewSource;
}> = ({ asset, onSelect, assetViewSource = 'wallet_screen' }) => {
    const { fiat } = useAppContext();
    const openAsset = useOpenAssetPage();
    const openPerps = useOpenPerps();
    const { network } = parseAssetIdHead(asset.assetId);
    const native = isNativeRow(asset.assetId);
    const perpMarketId = perpsMarketIdFromAssetId(asset.assetId);

    const handleClick = () => {
        if (onSelect) onSelect();
        if (perpMarketId !== undefined) {
            openPerps(perpsMarketPath(perpMarketId), 'search');
        } else {
            openAsset(asset.assetId, assetViewSource);
        }
    };

    const priceNum = parsePriceNumber(asset.price);
    const diff = formatPercentChange(asset.change24hPercent);

    return (
        <TokenCell
            onClick={handleClick}
            icon={
                perpMarketId !== undefined ? (
                    <TokenImage src={asset.image} className="size-11 bg-backgroundContentTint" />
                ) : (
                    <TokenCellIcon assetId={asset.assetId} image={asset.image} />
                )
            }
            title={asset.symbol}
            titleExtras={
                perpMarketId !== undefined ? (
                    !!asset.maxLeverage && (
                        <ChainChip label={formatPerpsLeverage(asset.maxLeverage)} />
                    )
                ) : (
                    <>
                        <TokenTrustedBadge verification={asset.verification} />
                        {!native && <ChainChip label={networkLabel(network)} />}
                    </>
                )
            }
            subtitle={asset.name}
            rightPrimary={priceNum !== undefined ? formatFiatCurrency(fiat, priceNum) : undefined}
            rightSecondary={
                asset.verification === 'none' || asset.verification === 'blacklist' ? (
                    <TokenVerificationWarning verification={asset.verification} />
                ) : (
                    diff && <span className={diffColorClass(asset.change24hPercent)}>{diff}</span>
                )
            }
        />
    );
};
