import {
    RpcMethod,
    RpcResponses,
    SIGN_DATA_ERROR_CODES,
    TonConnectAppRequestPayload,
    WalletResponse
} from '@tonkeeper/core/dist/entries/tonConnect';
import { FC, useMemo } from 'react';
import { TonTransactionNotification } from './TonTransactionNotification';
import { SignDataNotification } from './SignDataNotification';
import {
    sendTransactionErrorResponse,
    sendTransactionFailureResponse,
    sendTransactionSuccessResponse
} from '@tonkeeper/core/dist/service/tonConnect/connectService';
import {
    useTrackDappTransactionSent,
    useTrackerTonConnectSendSuccess,
    useTrackTonConnectActionRequest
} from '../../hooks/analytics/events-hooks';
import { TonConnectRequestAnalyticsProvider } from '../../hooks/analytics/ton-connect';

export const TonConnectRequestNotification: FC<{
    request: TonConnectAppRequestPayload | undefined;
    handleClose: (result: WalletResponse<RpcMethod>) => void;
    waitInvalidation?: boolean;
}> = ({ request, handleClose, waitInvalidation }) => {
    useTrackTonConnectActionRequest(request?.connection?.manifest.url);
    const trackSendSuccess = useTrackerTonConnectSendSuccess();
    const trackTransactionSent = useTrackDappTransactionSent();
    const connectionType = request?.connection.type;
    const dappUrl = request?.connection.manifest.url;
    const analyticsRequest = useMemo(
        () => (connectionType ? { connectionType, dappUrl } : null),
        [connectionType, dappUrl]
    );

    return (
        <TonConnectRequestAnalyticsProvider value={analyticsRequest}>
            <TonTransactionNotification
                params={request?.kind === 'sendTransaction' ? request.payload : null}
                walletId={request?.walletId}
                dappUrl={request?.connection.manifest.url}
                handleClose={(result, failure) => {
                    if (request) {
                        handleClose(
                            result
                                ? sendTransactionSuccessResponse(request.id, result.boc)
                                : failure?.sendFailed
                                ? sendTransactionFailureResponse(request.id)
                                : sendTransactionErrorResponse(request.id)
                        );
                        if (result) {
                            trackSendSuccess({
                                dappUrl: request.connection.manifest.url,
                                sender: result.senderChoice
                            });
                            trackTransactionSent({
                                dappUrl: request.connection.manifest.url,
                                connectionType: request.connection.type,
                                senderChoice: result.senderChoice
                            });
                        }
                    }
                }}
                waitInvalidation={waitInvalidation}
            />
            <SignDataNotification
                origin={
                    request?.connection.type === 'injected'
                        ? request?.connection.webViewOrigin
                        : request?.connection.manifest.url
                }
                params={request?.kind === 'signData' ? request.payload : null}
                walletId={request?.walletId}
                handleClose={result => {
                    if (request) {
                        handleClose(
                            result
                                ? ({
                                      id: request.id,
                                      result: result
                                  } as RpcResponses['signData']['success'])
                                : ({
                                      id: request.id,
                                      error: {
                                          code: SIGN_DATA_ERROR_CODES.USER_REJECTS_ERROR,
                                          message: 'Reject Request'
                                      }
                                  } as RpcResponses['signData']['error'])
                        );
                    }
                }}
            />
        </TonConnectRequestAnalyticsProvider>
    );
};
