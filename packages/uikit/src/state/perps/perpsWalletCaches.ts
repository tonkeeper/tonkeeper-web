import { IAppSdk } from '@tonkeeper/core/dist/AppSdk';
import { IStorage } from '@tonkeeper/core/dist/Storage';
import { accountsStorage } from '@tonkeeper/core/dist/service/accountsStorage';
import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { forgetPerpsWalletData } from '@tonkeeper/core/dist/service/perps/perpsWalletData';
import { PerpsReadOnlyToken } from '@tonkeeper/core/dist/service/perps/perpsReadOnlyToken';
import { PerpsTradingService } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingService';
import { getAccountSecret } from '@tonkeeper/core/dist/service/sign/secrets';

/** One trading service per wallet for the whole app. */
export const perpsTradingServices = new Map<string, Promise<PerpsTradingService>>();

export const perpsReadOnlyTokens = new Map<string, PerpsReadOnlyToken>();

/**
 * The wallet's mnemonic, read from an account that holds the wallet when it
 * is asked for: accounts of one seed share the wallet, and the account a
 * cached service or token was made for may have been removed since.
 */
export const perpsWalletMnemonic = async (sdk: IAppSdk, walletId: string): Promise<string[]> => {
    const accounts = await accountsStorage(sdk.storage).getAccounts();
    const holder = accounts.find(
        account => multichainApiWalletCredentials(account)?.walletId === walletId
    );
    if (!holder) throw new Error('No account holds this wallet');
    const secret = await getAccountSecret(sdk, holder.id);
    if (secret.type !== 'mnemonic') throw new Error('Perps requires a mnemonic account');
    return secret.mnemonic;
};

/**
 * Drops what is cached and stored for a wallet no account holds any more:
 * its services and tokens, and everything `forgetPerpsWalletData` removes.
 */
export const forgetPerpsWalletCaches = async (storage: IStorage, walletId: string) => {
    perpsTradingServices.delete(walletId);
    perpsReadOnlyTokens.delete(walletId);
    await forgetPerpsWalletData(storage, walletId);
};
