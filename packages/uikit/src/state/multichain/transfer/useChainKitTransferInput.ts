import { useMemo } from 'react';
import {
    MultichainTransferInput,
    parseTransferAsset
} from '@tonkeeper/core/dist/service/chainkit/multichainTransferService';
import { chainKitAddressTypeOfWallet } from '@tonkeeper/core/dist/service/chainkit/chainKitClient';
import type { MultichainWalletAsset } from '@tonkeeper/core/dist/service/multichainWalletService';

import { useActiveWalletForChain } from '../../wallet';

/** The chain-kit transfer of a send state, or `undefined` while the wallet has no address on the chain. */
export const useChainKitTransferInput = (
    asset: MultichainWalletAsset,
    transfer: Pick<MultichainTransferInput, 'toAddress' | 'amount' | 'isMax' | 'comment'>
): MultichainTransferInput | undefined => {
    const fromWallet = useActiveWalletForChain(asset.chain);
    const { toAddress, amount, isMax, comment } = transfer;

    return useMemo(() => {
        const parsed = parseTransferAsset(asset.assetId, {
            symbol: asset.symbol,
            name: asset.name,
            decimals: asset.decimals
        });
        if (!parsed || !fromWallet?.rawAddress) return undefined;
        return {
            asset: parsed,
            fromAddress: fromWallet.rawAddress,
            fromAddressType: chainKitAddressTypeOfWallet(fromWallet),
            toAddress,
            amount,
            isMax,
            comment
        };
    }, [asset, fromWallet, toAddress, amount, isMax, comment]);
};
