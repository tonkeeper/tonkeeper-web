/**
 * Utils methods to support services process dApp requests
 */

import { TonConnectError } from '@tonkeeper/core/dist/entries/exception';
import { CONNECT_EVENT_ERROR_CODES } from '@tonkeeper/core/dist/entries/tonConnect';
import { backgroundEventsEmitter, PayloadRequest } from '../../event';

let lastPopupRequestId = 0;

/**
 * Pages number their own requests, so two tabs can use the same id. The popup
 * and the background match an answer to its request by this id instead.
 */
export const nextPopupRequestId = (): number => {
    lastPopupRequestId = Math.max(Date.now(), lastPopupRequestId + 1);
    return lastPopupRequestId;
};

export const awaitPopupResponse = <Payload>(id: number) => {
    return new Promise<Payload>((resolve, reject) => {
        const approve = (options: { params: PayloadRequest<Payload> }) => {
            if (options.params.id === id) {
                backgroundEventsEmitter.off('approveRequest', approve);
                backgroundEventsEmitter.off('rejectRequest', cancel);
                backgroundEventsEmitter.off('failRequest', fail);
                backgroundEventsEmitter.off('closedPopUp', close);
                resolve(options.params.payload);
            }
        };
        const close = () => {
            backgroundEventsEmitter.off('approveRequest', approve);
            backgroundEventsEmitter.off('rejectRequest', cancel);
            backgroundEventsEmitter.off('failRequest', fail);
            backgroundEventsEmitter.off('closedPopUp', close);
            reject(
                new TonConnectError('Pop-up closed', CONNECT_EVENT_ERROR_CODES.USER_REJECTS_ERROR)
            );
        };
        const cancel = (options: { params: number }) => {
            if (options.params === id) {
                backgroundEventsEmitter.off('approveRequest', approve);
                backgroundEventsEmitter.off('rejectRequest', cancel);
                backgroundEventsEmitter.off('failRequest', fail);
                backgroundEventsEmitter.off('closedPopUp', close);
                reject(
                    new TonConnectError(
                        'Reject request',
                        CONNECT_EVENT_ERROR_CODES.USER_REJECTS_ERROR
                    )
                );
            }
        };
        const fail = (options: { params: number }) => {
            if (options.params === id) {
                backgroundEventsEmitter.off('approveRequest', approve);
                backgroundEventsEmitter.off('rejectRequest', cancel);
                backgroundEventsEmitter.off('failRequest', fail);
                backgroundEventsEmitter.off('closedPopUp', close);
                reject(
                    new TonConnectError(
                        'Transaction was not confirmed',
                        CONNECT_EVENT_ERROR_CODES.UNKNOWN_ERROR
                    )
                );
            }
        };
        backgroundEventsEmitter.on('failRequest', fail);
        backgroundEventsEmitter.on('approveRequest', approve);
        backgroundEventsEmitter.on('rejectRequest', cancel);
        backgroundEventsEmitter.on('closedPopUp', close);
    });
};
