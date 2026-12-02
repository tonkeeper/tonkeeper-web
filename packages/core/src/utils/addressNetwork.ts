import { Address } from '@ton/core';
import { Network } from '../entries/network';

/**
 * The test-only bit of a friendly address is a flag, not a network binding.
 * It guards against sending to an address meant for the other network.
 * Raw addresses carry no flag and always pass.
 */
export const isTonAddressForNetwork = (address: string, network: Network): boolean => {
    let isTestOnly: boolean;
    try {
        isTestOnly = Address.parseFriendly(address).isTestOnly;
    } catch (_) {
        return true;
    }

    return isTestOnly === (network === Network.TESTNET);
};

export class TonAddressNetworkMismatchError extends Error {
    constructor() {
        super('Unsupported link: address belongs to another network');
    }
}
