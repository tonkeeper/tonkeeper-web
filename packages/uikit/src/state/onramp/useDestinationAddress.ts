import { useMemo } from 'react';
import { AccountMultichain } from '@tonkeeper/core/dist/entries/account';
import { rampWalletAddress } from '@tonkeeper/core/dist/onrampApi/rampWalletAddress';
import { useActiveAccount, useActiveTonNetwork } from '../wallet';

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
    const network = useActiveTonNetwork();
    return useMemo(() => {
        if (!assetId) return undefined;
        if (!(account instanceof AccountMultichain)) return undefined;
        return rampWalletAddress(account, assetId, network);
    }, [account, assetId, network]);
};
