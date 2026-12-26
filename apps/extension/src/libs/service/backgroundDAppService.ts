/**
 * Service methods and subscription to handle DApp events
 * Origin: https://github.com/OpenProduct/openmask-extension/blob/main/src/libs/service/backgroundDAppService.ts
 *
 */

import { TonConnectError } from '@tonkeeper/core/dist/entries/exception';
import {
    CONNECT_EVENT_ERROR_CODES,
    ConnectRequest,
    SignDataRequestPayload,
    TonConnectAccount,
    TonConnectTransactionPayload
} from '@tonkeeper/core/dist/entries/tonConnect';
import browser from 'webextension-polyfill';
import { DAppMessage, TonkeeperApiResponse } from '../../entries/message';
import { backgroundEventsEmitter } from '../event';
import {
    isDappConnectedToExtension,
    tonConnectDisconnect,
    tonConnectReConnect,
    tonConnectRequest,
    tonConnectSignData,
    tonConnectTransaction
} from './dApp/tonConnectService';
import { createTonapiRequest } from './backgroundTonapiService';
import { processInterceptTonLink } from './backgroundTonLinkService';
import { evmNotifyDisconnected, handleEvmRequest, isEvmMethod } from './dApp/evmService';
import { handleBitcoinRequest, revokeBitcoinConnection } from './dApp/bitcoinService';

const contentScriptPorts = new Set<browser.Runtime.Port>();

const providerResponse = (
    id: number,
    method: string,
    result: undefined | unknown,
    error?: TonConnectError
): TonkeeperApiResponse => {
    return {
        type: 'TonkeeperAPI',
        message: {
            jsonrpc: '2.0',
            id,
            method,
            result,
            error: error
                ? {
                      message: error.message,
                      code: error.code
                  }
                : undefined
        }
    };
};

const providerTonConnectEvent = (id: number, event: 'disconnect') => {
    return {
        type: 'TonkeeperAPI',
        message: {
            jsonrpc: '2.0',
            id,
            event,
            payload: {}
        }
    };
};

export const handleDAppConnection = (port: browser.Runtime.Port) => {
    contentScriptPorts.add(port);
    port.onMessage.addListener(async (msg, contentPort) => {
        if (msg.type !== 'TonkeeperProvider' || !msg.message) {
            return;
        }

        const [result, error] = await handleDAppMessage(msg.message, port)
            .then(r => [r, undefined] as const)
            .catch((e: TonConnectError) => [undefined, e] as const);

        if (contentPort) {
            contentPort.postMessage(
                providerResponse(msg.message.id, msg.message.method, result, error)
            );
        }
    });
    port.onDisconnect.addListener(async p => {
        revokeBitcoinConnection(p);
        if (p.sender?.url) {
            const dappIsConnected = await isDappConnectedToExtension(new URL(p.sender.url).origin);
            if (dappIsConnected) {
                return;
            }
        }
        contentScriptPorts.delete(p);
    });
};

const handleDAppMessage = async (message: DAppMessage, port: browser.Runtime.Port): Promise<unknown> => {
    // Bitcoin accepts only the browser-stamped top-frame origin, never a decoded or supplied alias.
    if (message.method === 'bitcoin_connect' || message.method === 'bitcoin_signMessage') {
        return handleBitcoinRequest(port, message.origin, message.method, message.params);
    }
    const origin = decodeURIComponent(message.origin);

    switch (message.method) {
        case 'ping': {
            return 'pong';
        }
        case 'tonConnect_connect': {
            return tonConnectRequest(origin, message.params[0] as ConnectRequest);
        }
        case 'tonConnect_reconnect': {
            return tonConnectReConnect(origin);
        }
        case 'tonConnect_disconnect': {
            return tonConnectDisconnect(message.id, origin);
        }
        case 'tonConnect_sendTransaction': {
            return tonConnectTransaction(
                origin,
                message.params[0] as TonConnectTransactionPayload,
                message.params[1] as TonConnectAccount | undefined
            );
        }
        case 'tonConnect_signData': {
            return tonConnectSignData(origin, message.params[0] as SignDataRequestPayload);
        }
        case 'tonapi_request': {
            const isConnected = await isDappConnectedToExtension(origin);
            if (!isConnected) {
                throw new TonConnectError(
                    "dApp don't have an access to tonapi",
                    CONNECT_EVENT_ERROR_CODES.BAD_REQUEST_ERROR
                );
            }
            return createTonapiRequest(
                origin,
                message.params[0] as string,
                message.params[1] as RequestInit | undefined
            );
        }
        case 'tonLink_intercept': {
            const isConnected = await isDappConnectedToExtension(origin);
            if (!isConnected) {
                throw new TonConnectError(
                    "dApp don't have an access to wallet",
                    CONNECT_EVENT_ERROR_CODES.BAD_REQUEST_ERROR
                );
            }
            return processInterceptTonLink(origin, message.params[0]);
        }
        default:
            if (isEvmMethod(message.method)) {
                return handleEvmRequest(origin, message.method, message.params, message.pageMeta);
            }
            throw new TonConnectError(
                `Method "${message.method}" not implemented`,
                CONNECT_EVENT_ERROR_CODES.METHOD_NOT_SUPPORTED
            );
    }
};

export const subscriptionDAppNotifications = () => {
    backgroundEventsEmitter.on('evmEvent', message => {
        const { origins, name, data } = message.params;
        [...contentScriptPorts.values()]
            .filter(p => p.sender?.url && origins.includes(new URL(p.sender.url).origin))
            .forEach(port => {
                try {
                    port.postMessage({ type: 'TonkeeperEvmEvent', event: { name, data } });
                } catch (e) {
                    console.error(e);
                }
            });
    });

    backgroundEventsEmitter.on('evmDisconnect', message => {
        evmNotifyDisconnected(message.params);
    });

    backgroundEventsEmitter.on('tonConnectDisconnect', async message => {
        const dappHosts = message.params.map(parap => new URL(parap).host);
        const ports = [...contentScriptPorts.values()].filter(
            p => p.sender?.url && dappHosts.includes(new URL(p.sender.url).host)
        );

        if (ports.length) {
            ports.forEach(port => {
                try {
                    port.postMessage(providerTonConnectEvent(Date.now(), 'disconnect'));
                } catch (e) {
                    console.error(e);
                }
                contentScriptPorts.delete(port);
            });
        }
    });
};
