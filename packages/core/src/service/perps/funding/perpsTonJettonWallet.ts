import { APIConfig } from '../../../entries/apis';
import { AccountsApi } from '../../../tonApiV2';

/** The address of the owner's wallet for a jetton, as the TON indexer names it. */
export const resolvePerpsTonJettonWallet = async (
    api: APIConfig,
    owner: string,
    jetton: string
): Promise<string> => {
    const balance = await new AccountsApi(api.tonApiV2).getAccountJettonBalance({
        accountId: owner,
        jettonId: jetton
    });
    return balance.walletAddress.address;
};
