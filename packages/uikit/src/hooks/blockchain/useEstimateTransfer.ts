import { useQuery } from '@tanstack/react-query';
import { Asset, isTonAsset, isTronAsset } from '@tonkeeper/core/dist/entries/crypto/asset/asset';
import { AssetAmount } from '@tonkeeper/core/dist/entries/crypto/asset/asset-amount';
import { TonAsset } from '@tonkeeper/core/dist/entries/crypto/asset/ton-asset';
import { Estimation, RecipientData, TonRecipientData } from '@tonkeeper/core/dist/entries/send';
import { QueryKey } from '../../libs/queryKey';
import { DefaultRefetchInterval } from '../../state/tonendpoint';
import {
    BATTERY_SENDER_CHOICE,
    EXTERNAL_SENDER_CHOICE,
    TonSenderTypeUserAvailable,
    useGetEstimationSender
} from './useSender';
import { useTonAssetTransferService } from './useBlockchainService';
import { useNotifyErrorHandle } from '../useNotification';
import { seeIfValidTonAddress } from '@tonkeeper/core/dist/utils/common';
import { useToQueryKeyPart } from '../useToQueryKeyPart';
import { useMemo } from 'react';
import { assertUnreachable } from '@tonkeeper/core/dist/utils/types';
import { TRON_USDT_ASSET } from '@tonkeeper/core/dist/entries/crypto/asset/constants';
import { TronAsset } from '@tonkeeper/core/dist/entries/crypto/asset/tron-asset';
import { TronSenderType, useTronEstimationSender } from './sender/useTronSender';
import { AllChainsSenderType } from './sender/sender-type';
import { NotEnoughBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBalanceError';
import { isRateLimitError } from '@tonkeeper/core/dist/utils/rate-limit';
import { NotEnoughGaslessBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughGaslessBalanceError';

/** A balance the wallet can't cover: the screen shows it, and asking again won't change it. */
const isShortBalance = (e: unknown) =>
    e instanceof NotEnoughBalanceError || e instanceof NotEnoughGaslessBalanceError;

export function useEstimateTransfer({
    recipient,
    amount,
    isMax,
    senderType,
    enabled = true
}: {
    recipient: RecipientData;
    amount: AssetAmount<Asset>;
    isMax: boolean;
    senderType: AllChainsSenderType | undefined;
    enabled?: boolean;
}) {
    const tonSenderChoice = useMemo(() => {
        if (senderType === undefined || !isTonAsset(amount.asset)) {
            return undefined;
        }

        const tonSenderType = senderType as TonSenderTypeUserAvailable;

        if (tonSenderType === 'external') {
            return EXTERNAL_SENDER_CHOICE;
        }

        if (tonSenderType === 'battery') {
            return BATTERY_SENDER_CHOICE;
        }

        if (tonSenderType === 'gasless') {
            if (!isTonAsset(amount.asset)) {
                throw new Error('Unexpected asset');
            }

            return {
                type: 'gasless',
                asset: amount.asset
            } as const;
        }

        assertUnreachable(tonSenderType);
    }, [senderType, amount]);

    const getSender = useGetEstimationSender(tonSenderChoice);
    const transferService = useTonAssetTransferService();
    const notifyError = useNotifyErrorHandle();
    const getSenderKey = useToQueryKeyPart(getSender);
    const tronSender = useTronEstimationSender(
        isTronAsset(amount.asset) ? (senderType as TronSenderType) : undefined
    );

    return useQuery<Estimation, Error>(
        [
            QueryKey.estimate,
            recipient,
            amount,
            isMax,
            getSenderKey,
            tronSender,
            transferService,
            notifyError
        ],
        async (): Promise<Estimation> => {
            const comment = (recipient as TonRecipientData).comment;
            try {
                if (isTonAsset(amount.asset)) {
                    if (!('toAccount' in recipient)) {
                        throw new Error('Invalid recipient');
                    }
                    return await transferService.estimate(await getSender!(), {
                        to: seeIfValidTonAddress(recipient.address.address)
                            ? recipient.address.address
                            : recipient.toAccount.address,
                        amount: amount as AssetAmount<TonAsset>,
                        isMax,
                        payload: comment ? { type: 'comment', value: comment } : undefined
                    });
                } else if (amount.asset.id === TRON_USDT_ASSET.id) {
                    return await tronSender!.estimate(
                        recipient.address.address,
                        amount as AssetAmount<TronAsset>
                    );
                } else {
                    throw new Error('Unexpected asset');
                }
            } catch (e) {
                if (!isShortBalance(e)) {
                    await notifyError(e);
                }
                throw e;
            }
        },
        {
            refetchInterval: (_data, query) =>
                isTronAsset(amount.asset) || query.state.status === 'error'
                    ? false
                    : DefaultRefetchInterval,
            refetchOnMount: 'always',
            enabled: enabled && !!getSender && senderType !== undefined,
            retry: (failureCount, e) =>
                !isTronAsset(amount.asset) &&
                !isShortBalance(e) &&
                !isRateLimitError(e) &&
                failureCount < 2
        }
    );
}
