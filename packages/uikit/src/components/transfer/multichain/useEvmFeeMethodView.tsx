import { ReactNode, useMemo } from 'react';
import BigNumber from 'bignumber.js';

import {
    EvmFeeMethod,
    findHeldAsset
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessFees';
import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';

import { useAppContext } from '../../../hooks/appContext';
import { useTranslation } from '../../../hooks/translation';
import IcBatteryFlash44 from '../../../icons/components/IcBatteryFlash44';
import { useMultichainWalletAssets } from '../../../state/multichain/useMultichainWalletAssets';
import { parseAssetIdHead } from '../../../pages/home/multichain/multichain-utils';
import { FeeTextParts, fiatOf, useFeeTextFormatter, useNativeAsset } from './SendConfirmShell';
import { FeeMethodBatteryIcon } from './SendFeeMethodSheet';
import { AssetIcon } from './multichainSendShared';

/** How an EVM fee method reads in the confirm row and in the method picker. */
export const useEvmFeeMethodView = (network: string) => {
    const { t } = useTranslation();
    const { fiat } = useAppContext();
    const batteryText = useFeeTextFormatter();
    const nativeAsset = useNativeAsset(network);
    const { data: assetsData } = useMultichainWalletAssets();
    const held = useMemo(
        () =>
            (assetsData?.assets ?? [])
                .filter(a => parseAssetIdHead(a.assetId).network === network)
                .map(a => ({
                    assetId: a.assetId,
                    balance: BigInt(a.balance.split('.')[0] || '0'),
                    symbol: a.symbol,
                    decimals: a.decimals,
                    asset: a
                })),
        [assetsData, network]
    );

    const heldOf = (method: EvmFeeMethod) =>
        method.kind === 'token' ? findHeldAsset(held, method.relayerAssetId ?? '') : undefined;

    const partsOf = (method: EvmFeeMethod): FeeTextParts => {
        if (method.kind === 'battery') {
            return batteryText({ type: 'battery', charges: Number(method.fee) });
        }
        const relative = new BigNumber(method.fee.toString()).shiftedBy(-method.decimals);
        const amount = formatAmount(relative, { unit: method.symbol });
        const price = method.kind === 'coin' ? nativeAsset?.price : heldOf(method)?.asset.price;
        const fiatText = fiatOf(fiat, relative, price);
        return {
            amount,
            fiatText,
            unit: method.symbol,
            row: fiatText ? { value: fiatText, unit: method.symbol } : { value: amount }
        };
    };

    const titleOf = (method: EvmFeeMethod): string =>
        method.kind === 'battery'
            ? t('battery_title')
            : method.kind === 'coin'
            ? nativeAsset?.symbol ?? method.symbol
            : method.symbol;

    const iconOf = (method: EvmFeeMethod): ReactNode => {
        if (method.kind === 'battery') {
            return (
                <FeeMethodBatteryIcon>
                    <IcBatteryFlash44 />
                </FeeMethodBatteryIcon>
            );
        }
        if (method.kind === 'coin') {
            return (
                nativeAsset && <AssetIcon asset={nativeAsset} size={44} withChainBadge={false} />
            );
        }
        const holding = heldOf(method);
        if (holding) return <AssetIcon asset={holding.asset} size={44} withChainBadge={false} />;
        return method.image ? (
            <img src={method.image} alt="" className="size-11 rounded-full" />
        ) : null;
    };

    /** What tops up the method's paying balance: the battery, or the paying asset's id. */
    const topUpOf = (method: EvmFeeMethod): 'battery' | { assetId: string } | undefined =>
        method.kind === 'battery'
            ? 'battery'
            : method.kind === 'coin'
            ? nativeAsset && { assetId: nativeAsset.assetId }
            : { assetId: heldOf(method)?.assetId ?? method.relayerAssetId ?? '' };

    return { nativeAsset, held, partsOf, titleOf, iconOf, topUpOf };
};
