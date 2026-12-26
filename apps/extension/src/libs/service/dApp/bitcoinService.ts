import type browser from 'webextension-polyfill';
import { decodeBitcoinAddress, decodeBitcoinMessageRequest } from '@tonkeeper/core/dist/service/walletConnect/wcBitcoinRequest';
import type { NotificationData } from '../../event';
import { customPopupManager } from '../../background/custom-popup-manager';
import { showNotificationInPopup } from '../backgroundPopUpService';
import { awaitPopupResponse, nextPopupRequestId } from './utils';
import { createBitcoinPermissions, isBitcoinOrigin } from './bitcoinPermissions';

const permissions = createBitcoinPermissions();
const pending = new WeakSet<object>();

class BitcoinRpcError extends Error {
    constructor(message: string, readonly code: number) {
        super(message);
    }
}

const ask = async (notification: NotificationData): Promise<unknown> => {
    const closePopup = await customPopupManager.openPopup();
    try {
        const response = awaitPopupResponse<unknown>(notification.id);
        showNotificationInPopup(notification);
        return await response;
    } finally {
        closePopup();
    }
};

export const revokeBitcoinConnection = (port: browser.Runtime.Port): void => {
    permissions.revoke(port);
};

export const handleBitcoinRequest = async (
    port: browser.Runtime.Port,
    origin: string,
    method: string,
    params: unknown[]
): Promise<unknown> => {
    if (!isBitcoinOrigin(origin, port.sender?.url, port.sender?.frameId)) {
        throw new BitcoinRpcError('Invalid Bitcoin request origin', 4100);
    }
    if (!Array.isArray(params)) throw new BitcoinRpcError('Invalid parameters', -32602);
    if (pending.has(port)) throw new BitcoinRpcError('Bitcoin request already pending', -32002);

    pending.add(port);
    let disconnected = false;
    const onDisconnect = () => { disconnected = true; permissions.revoke(port); };
    port.onDisconnect.addListener(onDisconnect);
    try {
        if (method === 'bitcoin_connect') {
            if (params.length !== 0) throw new BitcoinRpcError('Invalid parameters', -32602);
            permissions.revoke(port);
            const result = await ask({
                kind: 'bitcoinProofRequest', id: nextPopupRequestId(), origin,
                data: { action: 'connect' }
            }) as { accountId?: unknown; address?: unknown } | undefined;
            if (disconnected || typeof result?.accountId !== 'string' ||
                typeof result.address !== 'string') {
                throw new BitcoinRpcError('Connection not approved', 4001);
            }
            decodeBitcoinAddress(result.address);
            permissions.approve(port, { origin, accountId: result.accountId, address: result.address });
            return { address: result.address };
        }

        if (method !== 'bitcoin_signMessage') throw new BitcoinRpcError('Unsupported method', 4200);
        if (params.length !== 1) throw new BitcoinRpcError('Invalid parameters', -32602);

        let decoded: ReturnType<typeof decodeBitcoinMessageRequest>;
        try {
            decoded = decodeBitcoinMessageRequest(params[0]);
            // Refuse invisible direction/layout controls in a message shown for approval.
            if (/[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/u.test(decoded.message)) {
                throw new Error('Unsupported message controls');
            }
        } catch {
            throw new BitcoinRpcError('Invalid BIP-322 parameters', -32602);
        }
        const grant = permissions.consume(port, origin, decoded.address);
        if (!grant) throw new BitcoinRpcError('Bitcoin connection not authorized', 4100);

        const payload = params[0] as { address: string; message: string; protocol: 'bip322' };
        const result = await ask({
            kind: 'bitcoinProofRequest', id: nextPopupRequestId(), origin,
            data: { action: 'sign', accountId: grant.accountId, address: grant.address, payload }
        }) as { address?: unknown; signature?: unknown } | undefined;
        if (disconnected || result?.address !== grant.address ||
            typeof result.signature !== 'string' ||
            !/^(?:[0-9a-fA-F]{2}){1,1000}$/.test(result.signature)) {
            throw new BitcoinRpcError('Bitcoin signature not returned', 4001);
        }
        return { address: result.address, signature: result.signature };
    } finally {
        port.onDisconnect.removeListener(onDisconnect);
        pending.delete(port);
    }
};
