import { FC } from 'react';

import { TokenSwitch } from '../../../../primitives';
import { isNativeRow, networkIcon, parseAssetIdHead } from '../multichain-utils';

/**
 * The asset pill of a funding field, the same `TokenSwitch` the swap form
 * shows; a token carries its chain badge.
 */
export const PerpsAssetSwitch: FC<{
    asset: { assetId: string; symbol: string; image?: string };
    onClick: () => void;
    disabled?: boolean;
}> = ({ asset, onClick, disabled }) => {
    const { network } = parseAssetIdHead(asset.assetId);
    const native = isNativeRow(asset.assetId);
    return (
        <TokenSwitch
            icon={asset.image ? <img src={asset.image} alt="" /> : networkIcon(network)}
            chainBadge={native ? undefined : networkIcon(network)}
            symbol={asset.symbol}
            onClick={onClick}
            disabled={disabled}
            className="shrink-0"
        />
    );
};
