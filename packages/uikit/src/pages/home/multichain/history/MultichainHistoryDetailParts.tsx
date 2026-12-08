import { FC, ReactNode } from 'react';
import BigNumber from 'bignumber.js';

import {
    MultichainActivityAsset,
    MultichainExplorerLink
} from '@tonkeeper/core/dist/service/multichainActivityService';
import { FiatCurrencies } from '@tonkeeper/core/dist/entries/fiat';
import { isPlaceholderTokenImage } from '@tonkeeper/core/dist/service/multichainWalletService';

import { Button } from '../../../../primitives';
import { cn } from '../../../../libs/css';
import { useAppSdk } from '../../../../hooks/appSdk';
import { formatFiatCurrency } from '../../../../hooks/balance';
import { useTranslation } from '../../../../hooks/translation';
import { useAssetDetails } from '../../../../state/trading/useAssetDetails';
import { useMultichainWalletAssets } from '../../../../state/multichain/useMultichainWalletAssets';
import IcGlobe16 from '../../../../icons/components/IcGlobe16';
import { isNativeRow, networkIcon, parseAssetIdHead } from '../multichain-utils';
import { TokenImage } from '../TokenImage';

const assetType = (token: MultichainActivityAsset | undefined): string =>
    token ? parseAssetIdHead(token.assetId).type : 'coin';

/**
 * Same rule as the portfolio row: a chain's own coin is shown as the chain
 * icon itself, so it carries no chain badge; everything else gets one.
 */
export const showsChainBadge = (token: MultichainActivityAsset | undefined): boolean =>
    token !== undefined && !isNativeRow(token.assetId);

const realImage = (image: string | undefined): string | undefined =>
    image && !isPlaceholderTokenImage(image) ? image : undefined;

/**
 * The art for an activity's token. The feed's own `image` is the first
 * choice; when the backend sent none (or its placeholder), the wallet's
 * balance list and then the trading catalog are asked for the same asset
 * id — both routinely know a token the activity indexer has no art for.
 * Coins carry no image at all and draw the chain icon via the fallback.
 */
export function useActivityTokenImage(
    token: MultichainActivityAsset | undefined
): string | undefined {
    const { data: portfolio } = useMultichainWalletAssets();
    const feedImage = realImage(token?.image);
    const portfolioImage = realImage(
        portfolio?.assets.find(a => a.assetId === token?.assetId)?.image
    );
    const needsCatalog =
        token !== undefined &&
        !feedImage &&
        !portfolioImage &&
        assetType(token) !== 'coin' &&
        assetType(token) !== 'nft';
    const { data: details } = useAssetDetails(needsCatalog ? token?.assetId ?? '' : '');
    return feedImage ?? portfolioImage ?? realImage(details?.asset.image);
}

/** Portfolio avatar recipe: the remote art, else the local chain icon. */
export const TokenCircle: FC<{ src?: string; chain: string; className: string }> = ({
    src,
    chain,
    className
}) => (
    <TokenImage
        src={src}
        fallback={networkIcon(chain)}
        className={cn('bg-backgroundContent', className)}
    />
);

export const ChainBadge: FC<{ chain: string; className: string }> = ({ chain, className }) => (
    <div
        className={cn(
            'absolute overflow-hidden rounded-full border-4 border-backgroundPage [&>svg]:size-full',
            className
        )}
    >
        {networkIcon(chain)}
    </div>
);

export const AmountTitle: FC<{
    sign: string;
    amount: string;
    symbol: string;
    network?: string;
}> = ({ sign, amount, symbol, network }) => (
    <>
        {sign} {amount} {symbol}
        {network && (
            <>
                {' '}
                <span className="text-textTertiary">{network}</span>
            </>
        )}
    </>
);

export const Cell: FC<{ children: ReactNode; last?: boolean }> = ({ children, last }) => (
    <div className={cn('bg-backgroundContent px-4', !last && 'border-b border-separatorCommon')}>
        {children}
    </div>
);

export const LabelValueCell: FC<{
    label: ReactNode;
    value: ReactNode;
    sub?: ReactNode;
    last?: boolean;
    valueClassName?: string;
}> = ({ label, value, sub, last, valueClassName }) => (
    <Cell last={last}>
        <div className="flex flex-col justify-center py-4">
            <div className="flex items-start gap-2 text-body1">
                <span className="shrink-0 text-textSecondary">{label}</span>
                <span
                    className={cn(
                        'min-w-0 flex-1 text-right text-label1 text-textPrimary',
                        valueClassName
                    )}
                >
                    {value}
                </span>
            </div>
            {sub && <div className="text-right text-body2 text-textSecondary">{sub}</div>}
        </div>
    </Cell>
);

export function fiat(usd?: number): string | undefined {
    return usd === undefined
        ? undefined
        : formatFiatCurrency(FiatCurrencies.USD, new BigNumber(usd));
}

/** Opens the explorer page; the short hash inside copies the full one. */
export const ExplorerButton: FC<{ explorer: MultichainExplorerLink }> = ({ explorer }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    return (
        <Button
            variant="secondary"
            size="small"
            className="mt-4"
            leftIcon={<IcGlobe16 />}
            onClick={() => sdk.openPage(explorer.url)}
        >
            {t('multichain_history_transaction')}{' '}
            <span
                className="text-textTertiary hover:text-textSecondary"
                onClick={e => {
                    e.stopPropagation();
                    sdk.copyToClipboard(explorer.hash, t('copied'));
                }}
            >
                {explorer.shortHash}
            </span>
        </Button>
    );
};
