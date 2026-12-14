import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TON_ASSET } from '@tonkeeper/core/dist/entries/crypto/asset/constants';
import { TonAsset } from '@tonkeeper/core/dist/entries/crypto/asset/ton-asset';
import { ResponseError } from '@tonkeeper/core/dist/2faApi';
import { TonEstimation, TonRecipient } from '@tonkeeper/core/dist/entries/send';

import BigNumber from 'bignumber.js';
import {
    toAnalyticsFeeAsset,
    useAnalyticsAssetId,
    useTrackTransactionSent
} from '../analytics/events-hooks';
import { useActiveAccount, useActiveApi } from '../../state/wallet';
import { isAccountTonWalletStandard } from '@tonkeeper/core/dist/entries/account';
import { AssetAmount } from '@tonkeeper/core/dist/entries/crypto/asset/asset-amount';
import { useNotifyErrorHandle } from '../useNotification';
import { TonSenderChoiceUserAvailable, useGetSender } from './useSender';
import { useTonAssetTransferService } from './useBlockchainService';
import { APIConfig } from '@tonkeeper/core/dist/entries/apis';
import { userInputAddressIsBounceable } from '@tonkeeper/core/dist/service/ton-blockchain/utils';
import { TransferParams } from '@tonkeeper/core/dist/service/ton-blockchain/ton-asset-transaction.service';

export type MultiSendFormTokenized = {
    rows: {
        receiver: TonRecipient | null;
        weiAmount: BigNumber;
        comment?: string;
    }[];
};

export async function multiSendFormToTransferMessages(
    api: APIConfig,
    asset: TonAsset,
    form: MultiSendFormTokenized
): Promise<TransferParams> {
    return Promise.all(
        form.rows.map(async row => {
            const receiver = row.receiver!;
            const bounce =
                (receiver as { bounce?: boolean }).bounce ??
                (await userInputAddressIsBounceable(api, receiver.address));
            return {
                to: receiver.address,
                amount: new AssetAmount({ asset, weiAmount: row.weiAmount }),
                bounce,
                payload: row.comment ? { type: 'comment' as const, value: row.comment } : undefined
            };
        })
    );
}

export function useSendMultiTransfer() {
    const account = useActiveAccount();
    const api = useActiveApi();
    const client = useQueryClient();
    const trackTransactionSent = useTrackTransactionSent();
    const assetId = useAnalyticsAssetId();

    const notifyError = useNotifyErrorHandle();
    const getSender = useGetSender();
    const transferService = useTonAssetTransferService();

    return useMutation<
        boolean,
        Error,
        {
            form: MultiSendFormTokenized;
            asset: TonAsset;
            estimation: TonEstimation;
            senderChoice: TonSenderChoiceUserAvailable;
        }
    >(async ({ form, asset, estimation, senderChoice }) => {
        const walletId = account.activeTonWallet.id;
        try {
            if (!isAccountTonWalletStandard(account)) {
                throw new Error("Can't send a transfer using this account");
            }

            if (account.type === 'ledger') {
                throw new Error("Can't estimate fee using ledger account");
            }

            await transferService.send(
                await getSender(senderChoice),
                estimation,
                await multiSendFormToTransferMessages(api, asset, form)
            );

            // One `transaction_sent` per multi-send, carrying the total moved
            // across all rows — the rows leave the wallet as a single batch.
            const totalWei = form.rows.reduce(
                (sum, row) => sum.plus(row.weiAmount),
                new BigNumber(0)
            );

            trackTransactionSent({
                category: 'transfer',
                category_detail: asset.id === TON_ASSET.id ? 'coin' : 'token',
                asset: assetId.fromAsset(asset),
                amount: new AssetAmount({ asset, weiAmount: totalWei }).relativeAmount.toNumber(),
                fee_asset: toAnalyticsFeeAsset(senderChoice.type)
            });
        } catch (e) {
            await notifyError(e, { sendFailedFallback: true });
            if (e instanceof ResponseError) {
                throw e;
            }
        }

        await client.invalidateQueries({
            predicate: query => query.queryKey.includes(walletId)
        });
        return true;
    });
}
