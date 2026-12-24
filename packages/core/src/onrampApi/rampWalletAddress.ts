import type { AccountMultichain } from '../entries/account';
import type { Network } from '../entries/network';
import { chainIdFromAssetId } from '../service/multichainWalletService';
import { formatAddress } from '../utils/common';

/**
 * The account's address on the chain of `assetId`, in the form ramp providers
 * accept. TON goes out user-friendly: providers reject the raw `0:…` form.
 * `undefined` when the account holds no address on that chain.
 */
export const rampWalletAddress = (
    account: Pick<AccountMultichain, 'getWalletByChain'>,
    assetId: string,
    network?: Network
): string | undefined => {
    const chainId = chainIdFromAssetId(assetId);
    if (!chainId) return undefined;
    const rawAddress = account.getWalletByChain(chainId)?.rawAddress;
    if (!rawAddress) return undefined;
    return chainId === 'ton' ? formatAddress(rawAddress, network) : rawAddress;
};
