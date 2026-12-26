import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { AccountMultichain } from '@tonkeeper/core/dist/entries/account';
import { walletConnectService } from '@tonkeeper/core/dist/service/walletConnect/walletConnectService';
import { sessionAddressesOn } from '@tonkeeper/core/dist/service/walletConnect/wcChains';
import {
    estimateWalletConnectSendFee,
    executeWalletConnectRequest,
    resumeWalletConnectTransaction
} from '@tonkeeper/core/dist/service/walletConnect/wcExecutors';
import {
    WalletConnectEvmTransaction,
    WalletConnectRequestPayload
} from '@tonkeeper/core/dist/service/walletConnect/wcRequestTypes';
import { wcSignedTransactions } from '@tonkeeper/core/dist/service/walletConnect/wcSignedTransactions';
import {
    EvmNonceTakenError,
    isEvmBroadcastRefusal
} from '@tonkeeper/core/dist/service/chainkit/evmBroadcast';
import { isBroadcastOutcomeUnknown } from '@tonkeeper/core/dist/utils/broadcastOutcome';

import { useAppSdk } from '../hooks/appSdk';
import { useBroadcastStatus } from '../hooks/useBroadcastStatus';
import { useTranslation } from '../hooks/translation';
import { QueryKey } from '../libs/queryKey';
import { useWalletConnectSessions } from './walletConnect';
import { useAccountsState } from './wallet';

/**
 * Session-request handling, split from `state/walletConnect.ts` because
 * the executors statically pull chain-kit and ethers — only the
 * lazy-loaded confirm surface may import this module, keeping those out
 * of the boot chunk.
 */

/**
 * Head of the pending session-request queue. Requests are confirmed one
 * at a time; responding (approve, reject, expiry) advances the queue.
 */
export const useWalletConnectPendingRequest = () => {
    const [request, setRequest] = useState(() => walletConnectService.peekRequest());
    useEffect(
        () =>
            walletConnectService.requestsChanged$.subscribe(() =>
                setRequest(walletConnectService.peekRequest())
            ),
        []
    );
    return request;
};

/**
 * The multichain account a request addresses: the one recorded when the
 * session was approved, or — for sessions whose metadata was lost — the
 * account holding the wallet with the request's address.
 */
export const useWalletConnectRequestAccount = (
    request: WalletConnectRequestPayload | undefined
): AccountMultichain | undefined => {
    const accounts = useAccountsState();
    const { data: sessions } = useWalletConnectSessions();

    return useMemo(() => {
        if (!request) return undefined;
        const multichain = accounts.filter((a): a is AccountMultichain => a.type === 'multichain');
        const meta = sessions?.find(s => s.topic === request.topic)?.meta;
        const byMeta = meta && multichain.find(a => a.id === meta.accountId);
        if (byMeta) return byMeta;
        const chain =
            request.network === 'btc' || request.network === 'tron' || request.network === 'sol' ? request.network : 'evm';
        // Solana requests may leave out the signer; the session then names it.
        const session = walletConnectService.getActiveSessions()[request.topic];
        const address =
            request.address ||
            (session ? sessionAddressesOn(session.namespaces, request.network)[0] : undefined);
        if (!address) return undefined;
        return multichain.find(account => {
            const wallet = account.getWalletByChain(chain);
            if (!wallet || !('rawAddress' in wallet)) return false;
            return chain === 'evm'
                ? wallet.rawAddress.toLowerCase() === address.toLowerCase()
                : wallet.rawAddress === address;
        });
    }, [request, accounts, sessions]);
};

const isBroadcastRequest = ({ kind }: WalletConnectRequestPayload) =>
    kind === 'eth_sendTransaction' || kind === 'solana_signAndSendTransaction';

export const useExecuteWalletConnectRequest = () => {
    const sdk = useAppSdk();
    const { t } = useTranslation();
    const { checking, start, stopChecking, abandon } = useBroadcastStatus();
    const mutation = useMutation<
        void,
        Error,
        /** Without an account: finish the transaction already signed for the request. */
        { request: WalletConnectRequestPayload; account?: AccountMultichain }
    >(async ({ request, account }) => {
        const signed = wcSignedTransactions(sdk.storage);
        const { finish, ...status } = start();
        let result: unknown;
        try {
            result = account
                ? await executeWalletConnectRequest(sdk, account, request, {
                      ...status,
                      storage: sdk.storage
                  })
                : await resumeWalletConnectTransaction(sdk.storage, request, status);
        } catch (error) {
            // A send that failed for good answers the dApp: confirming the same
            // request again must not sign a second payment.
            const unknown = isBroadcastOutcomeUnknown(error);
            if (unknown || isEvmBroadcastRefusal(error)) {
                // The answer throws when offline or when the request has expired; the user
                // must read the warning in any case. An unanswered request keeps its
                // signed bytes only while they may be on chain: a refused payment must
                // not be sent later without a new confirmation. After a used nonce the
                // bytes stay: they cannot pay again, and a node that lags may not show
                // that they are the payment that used it.
                const keepSigned = unknown || error instanceof EvmNonceTakenError;
                sdk.topMessage(t(unknown ? 'send_may_have_been_sent' : 'send_failed'));
                try {
                    if (!keepSigned) await signed.delete(request);
                    await walletConnectService.respondFailure(
                        request.topic,
                        request.id,
                        error instanceof Error ? error.message : 'Transaction failed'
                    );
                    if (keepSigned) await signed.delete(request);
                } catch (answerError) {
                    console.error(answerError);
                }
            }
            throw error;
        } finally {
            finish();
        }
        try {
            await walletConnectService.respondSuccess(request.topic, request.id, result);
        } catch (error) {
            // The dApp does not know that it was paid and may ask again.
            if (isBroadcastRequest(request)) {
                sdk.topMessage(t('send_may_have_been_sent'));
            }
            throw error;
        }
        await signed.delete(request);
    });

    return { ...mutation, checking, stopChecking, abandon };
};

export const useRejectWalletConnectRequest = () => {
    const sdk = useAppSdk();
    const { t } = useTranslation();
    return useMutation<void, Error, WalletConnectRequestPayload>(async request => {
        const signed = wcSignedTransactions(sdk.storage);
        // An unreadable journal does not prove that nothing was signed.
        const maybeSent = await signed.get(request).then(
            entry => entry !== undefined,
            () => true
        );
        if (!maybeSent) {
            await walletConnectService.respondError(request.topic, request.id, 'USER_REJECTED');
            return;
        }
        // A signed payment may be on chain: the dApp must not read this as a refusal.
        sdk.topMessage(t('send_may_have_been_sent'));
        await walletConnectService.respondFailure(
            request.topic,
            request.id,
            'Transaction status is unknown'
        );
        await signed.delete(request);
    });
};

export const useWalletConnectSendFee = (request: WalletConnectRequestPayload | undefined) => {
    const isSend = request?.kind === 'eth_sendTransaction';
    return useQuery(
        [QueryKey.walletConnectSessions, 'fee', request?.topic, request?.id],
        () =>
            estimateWalletConnectSendFee(
                request!.network,
                (request as { transaction: WalletConnectEvmTransaction }).transaction
            ),
        { enabled: isSend }
    );
};
