import { useMemo } from 'react';
import { AccountMultichain } from '@tonkeeper/core/dist/entries/account';
import { chainIdFromAssetId } from '@tonkeeper/core/dist/service/multichainWalletService';
import { useActiveAccount } from '../wallet';

/**
 * Returns the on-ramp destination address for `assetId`'s chain on the
 * active `AccountMultichain`, or `undefined` if:
 *  - the active account isn't multichain,
 *  - the chain isn't enabled on the account,
 *  - or the `assetId` network isn't one the wallet holds an address on.
 *
 * Every EVM network resolves to the one EVM wallet, whose address is the
 * same on all of them.
 */
export const useDestinationAddress = (assetId: string | undefined): string | undefined => {
    const account = useActiveAccount();
    return useMemo(() => {
        if (!assetId) return undefined;
        if (!(account instanceof AccountMultichain)) return undefined;
        const chainId = chainIdFromAssetId(assetId);
        if (!chainId) return undefined;
        return account.getWalletByChain(chainId)?.rawAddress;
    }, [account, assetId]);
};
