import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TonAsset } from '@tonkeeper/core/dist/entries/crypto/asset/ton-asset';
import { Estimation, TonEstimation } from '@tonkeeper/core/dist/entries/send';
import { isStandardTonWallet } from '@tonkeeper/core/dist/entries/wallet';
import { TwoFAEncoder } from '@tonkeeper/core/dist/service/ton-blockchain/encoder/two-fa-encoder';
import { WalletMessageSender } from '@tonkeeper/core/dist/service/ton-blockchain/sender';
import { estimationSigner } from '@tonkeeper/core/dist/service/ton-blockchain/utils';
import { QueryKey } from '../../../libs/queryKey';
import { useGetAccountSigner } from '../../../state/mnemonic';
import { DefaultRefetchInterval } from '../../../state/tonendpoint';
import { useActiveAccount, useActiveApi, useActiveWallet } from '../../../state/wallet';
import { useNotifyErrorHandle } from '../../useNotification';
import { useTonRawTransactionService } from '../useBlockchainService';

/**
 * Removal is signed by the wallet key only. A plugin with foreign keys must never be asked
 * to confirm its own removal, so the 2FA sender is not used here.
 */
export function useEstimateRemoveTwoFAPlugin() {
    const rawTransactionService = useTonRawTransactionService();
    const notifyError = useNotifyErrorHandle();
    const wallet = useActiveWallet();
    const api = useActiveApi();

    return useQuery<TonEstimation, Error>(
        ['estimate-remove-2fa-plugin', wallet.id],
        async () => {
            try {
                if (!isStandardTonWallet(wallet)) {
                    throw new Error('Cant remove two fa plugin using this wallet');
                }
                const tx = new TwoFAEncoder(api, wallet.rawAddress).encodeRemovePlugin();
                return await rawTransactionService.estimate(
                    new WalletMessageSender(api, wallet, estimationSigner),
                    tx
                );
            } catch (e) {
                await notifyError(e);
                throw e;
            }
        },
        { refetchInterval: DefaultRefetchInterval, refetchOnMount: 'always' }
    );
}

export function useSendRemoveTwoFAPlugin(estimation: Estimation<TonAsset>) {
    const rawTransactionService = useTonRawTransactionService();
    const notifyError = useNotifyErrorHandle();
    const account = useActiveAccount();
    const wallet = useActiveWallet();
    const api = useActiveApi();
    const getSigner = useGetAccountSigner();
    const queryClient = useQueryClient();

    return useMutation<boolean, Error>(async () => {
        try {
            if (!isStandardTonWallet(wallet)) {
                throw new Error('Cant remove two fa plugin using this wallet');
            }
            const tx = new TwoFAEncoder(api, wallet.rawAddress).encodeRemovePlugin();
            const signer = await getSigner(account.id, wallet.id);
            if (signer.type === 'ledger') {
                throw new Error('Cant remove two fa plugin using this account');
            }
            await rawTransactionService.send(
                new WalletMessageSender(api, wallet, signer),
                estimation,
                tx
            );
        } catch (e) {
            await notifyError(e);
            return false;
        }

        await queryClient.invalidateQueries([QueryKey.twoFASecurityState]);
        await queryClient.invalidateQueries([QueryKey.twoFASecurityGuard]);
        await queryClient.invalidateQueries([QueryKey.twoFAWalletConfig]);
        return true;
    });
}
