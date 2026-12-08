import { FC, useState } from 'react';

import { MultichainWalletAsset } from '@tonkeeper/core/dist/service/multichainWalletService';

import { useTranslation } from '../../../../hooks/translation';
import { useTrackAssetButtonClick } from '../../../../hooks/analytics/asset-button-click';
import { PinnedActionBar, pinnedActionButtonClass } from '../PinnedActionBar';
import { MultichainSwapFlow } from '../swap/MultichainSwapFlow';

/**
 * Swap Buy/Sell bar pinned to the bottom of the asset page. Render it only
 * when the asset can be swapped — there is nothing else in it.
 */
export const MultichainAssetActionBar: FC<{
    asset: MultichainWalletAsset;
    hasBalance: boolean;
    compact?: boolean;
    onSwap?: (direction: 'buy' | 'sell') => void;
}> = ({ asset, hasBalance, compact = false, onSwap }) => {
    const { t } = useTranslation();
    const trackButtonClick = useTrackAssetButtonClick();
    const [swapDirection, setSwapDirection] = useState<'buy' | 'sell'>();
    const openSwap = (direction: 'buy' | 'sell') => {
        trackButtonClick(direction, asset.assetId);
        if (onSwap) onSwap(direction);
        else setSwapDirection(direction);
    };

    return (
        <PinnedActionBar
            compact={compact}
            className={compact ? 'px-4' : 'px-6'}
            after={
                // Mounted only once opened, which keeps the bar free of the
                // swap flow's data hooks until the user picks Buy or Sell.
                // The bar lets clicks through, so the flow takes them back.
                swapDirection && (
                    <div className="pointer-events-auto">
                        <MultichainSwapFlow
                            isOpen
                            onClose={() => setSwapDirection(undefined)}
                            initialAssetId={asset.assetId}
                            initialDirection={swapDirection}
                        />
                    </div>
                )
            }
        >
            <button
                type="button"
                onClick={() => openSwap('buy')}
                className={pinnedActionButtonClass}
            >
                {t('wallet_buy')}
            </button>
            {hasBalance && (
                <button
                    type="button"
                    onClick={() => openSwap('sell')}
                    className={pinnedActionButtonClass}
                >
                    {t('wallet_sell')}
                </button>
            )}
        </PinnedActionBar>
    );
};
