import { FC, useEffect, useState } from 'react';

import { AccountMultichain } from '@tonkeeper/core/dist/entries/account';
import { WalletConnectRequestPayload } from '@tonkeeper/core/dist/service/walletConnect/wcRequestTypes';
import { summarizeEvmTransaction } from '@tonkeeper/core/dist/service/walletConnect/wcRequestSummary';
import {
    nativeCoinAssetId,
    normalizeAnalyticsAssetId
} from '@tonkeeper/core/dist/analytics/asset-id';
import { Network } from '@tonkeeper/core/dist/entries/network';
import { isUserCancellation } from '@tonkeeper/core/dist/errors/UserCancelledError';
import { wcSignedTransactions } from '@tonkeeper/core/dist/service/walletConnect/wcSignedTransactions';

import {
    toAnalyticsAmount,
    useTrackTransactionSent
} from '../../../../hooks/analytics/events-hooks';
import { useAppSdk } from '../../../../hooks/appSdk';
import { useTranslation } from '../../../../hooks/translation';
import { Button, Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives';
import { ConfirmActionResult } from '../../../../components/shared/ConfirmActionResult';
import {
    useExecuteWalletConnectRequest,
    useRejectWalletConnectRequest
} from '../../../../state/walletConnectRequest';
import { DappRequestDetails, useDappRequestAssets } from './DappRequestDetails';

/**
 * "Confirm Action" sheet for a dApp-initiated WalletConnect request.
 * Confirming triggers the unlock flow, signs (and broadcasts where
 * applicable), and relays the JSON-RPC result back over the relay.
 */
export const WalletConnectConfirmSheet: FC<{
    request: WalletConnectRequestPayload | undefined;
    account: AccountMultichain | undefined;
    dappName?: string;
    dappUrl?: string;
}> = ({ request, account, dappName, dappUrl }) => {
    const { t } = useTranslation();
    const { nativeAsset, coin } = useDappRequestAssets(request?.network ?? 'eth');

    const execute = useExecuteWalletConnectRequest();
    const { mutate: reject } = useRejectWalletConnectRequest();
    const trackTransactionSent = useTrackTransactionSent();
    const sdk = useAppSdk();
    const requestKey = request && `${request.topic}:${request.id}`;
    // Confirm waits until it is known whether this request was already signed.
    const [readyKey, setReadyKey] = useState<string>();
    useEffect(() => {
        execute.abandon();
        execute.reset();
        setReadyKey(undefined);
        if (!request) return;
        let stale = false;
        wcSignedTransactions(sdk.storage)
            .get(request)
            .then(signed => {
                if (stale) return;
                setReadyKey(requestKey);
                if (signed) {
                    execute.mutate({ request }, { onSuccess: () => trackSent(request) });
                }
            })
            .catch(e => console.error(e));
        return () => {
            stale = true;
        };
        // Runs per incoming request only.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [requestKey]);

    // The raw signer / node message stays in the console; the sheet shows a
    // localized notice instead, and none at all for a dismissed unlock prompt.
    useEffect(() => {
        if (execute.error) console.error(execute.error);
    }, [execute.error]);
    const showError = execute.isError && !isUserCancellation(execute.error);

    const trackSent = (sent: WalletConnectRequestPayload) => {
        // Signing requests answer the dapp without touching the
        // chain; only the send methods broadcast.
        if (sent.kind !== 'eth_sendTransaction' && sent.kind !== 'solana_signAndSendTransaction') {
            return;
        }
        // A Solana transaction is opaque to the wallet, so it
        // reports as a contract call without an amount.
        const summary =
            sent.kind === 'eth_sendTransaction'
                ? summarizeEvmTransaction(sent.transaction)
                : undefined;
        const isPlainTransfer = summary?.kind === 'transfer';
        trackTransactionSent({
            category: isPlainTransfer ? 'transfer' : 'call',
            category_detail: isPlainTransfer ? 'coin' : 'unknown',
            // The wallet's own asset id for the chain when it's
            // loaded; the canonical form for the chain's coin otherwise.
            asset: nativeAsset?.assetId
                ? normalizeAnalyticsAssetId(nativeAsset.assetId)
                : nativeCoinAssetId(sent.network, Network.MAINNET),
            amount: summary?.value ? toAnalyticsAmount(summary.value, coin.decimals) : 0,
            fee_asset: 'coin',
            initiated_by: 'walletconnect',
            ...(dappUrl && { dapp_url: dappUrl })
        });
    };

    const onConfirm = () => {
        if (!request || !account) return;
        execute.mutate({ request, account }, { onSuccess: () => trackSent(request) });
    };
    const onClose = () => {
        if (execute.checking) execute.stopChecking();
        else if (request && !execute.isLoading) reject(request);
    };

    const status = execute.isLoading ? 'loading' : execute.isSuccess ? 'done' : 'idle';
    const action =
        status === 'done' ? (
            <ConfirmActionResult variant="done" label={t('send_done')} />
        ) : (
            <Button
                variant="primaryBlue"
                size="large"
                fullWidth
                loading={execute.isLoading}
                disabled={!account || execute.isLoading || readyKey !== requestKey}
                onClick={onConfirm}
            >
                {t('confirm')}
            </Button>
        );

    return (
        <Modal isOpen={request !== undefined} onClose={onClose} variant="content">
            {request && (
                <div className="flex min-h-full flex-col">
                    <DappRequestDetails
                        request={request}
                        account={account}
                        dappName={dappName}
                        dappUrl={dappUrl}
                    />

                    {execute.checking && (
                        <p className="px-1 pt-3 text-center text-body2 text-textSecondary">
                            {t('send_checking_status')}
                        </p>
                    )}

                    {showError && (
                        <p className="px-1 pt-3 text-center text-body2 text-accentRed">
                            {t('error_action_failed')}
                        </p>
                    )}

                    <ModalFooterPortal>
                        <ModalFooter>{action}</ModalFooter>
                    </ModalFooterPortal>
                </div>
            )}
        </Modal>
    );
};
