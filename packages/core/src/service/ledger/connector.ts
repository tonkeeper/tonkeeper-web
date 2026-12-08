import { TonTransport } from '@ton-community/ton-ledger';
import TransportWebHID from '@ledgerhq/hw-transport-webhid';
import TransportWebUSB from '@ledgerhq/hw-transport-webusb';
import TransportWebBLE from '@ledgerhq/hw-transport-web-ble';
import type Transport from '@ledgerhq/hw-transport';
import { assertUnreachable } from '../../utils/types';
import { waitTonAppReady } from './waitTonAppReady';
import { pTimeout } from '../../utils/common';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export type LedgerTonTransport = TonTransport;
export type LedgerTransaction = Parameters<TonTransport['signTransaction']>[1];
export type LedgerTonProofRequest = {
    domain: string;
    timestamp: number;
    payload: Buffer;
    testOnly?: boolean;
    bounceable?: boolean;
    chain?: number;
    subwalletId?: number;
    walletVersion?: 'v3r2' | 'v4';
};

export type LedgerTonProofResponse = {
    signature: Buffer;
    hash: Buffer;
};

export const connectLedger = async (transportType: 'wire' | 'bluetooth') => {
    let transport: Transport;

    if (transportType === 'wire') {
        if (await TransportWebHID.isSupported()) {
            transport = await connectWebHID();
        } else if (await TransportWebUSB.isSupported()) {
            transport = await connectWebUSB();
        } else {
            throw new Error('Ledger is not supported');
        }
    } else if (transportType === 'bluetooth') {
        if (await TransportWebBLE.isSupported()) {
            transport = await connectWebBLE();
        } else {
            throw new Error('Ledger is not supported');
        }
    } else {
        assertUnreachable(transportType);
    }

    return new TonTransport(transport);
};

export const waitLedgerTonAppReady = async (
    tonTransport: TonTransport,
    transportType: 'wire' | 'bluetooth',
    signal?: AbortSignal
): Promise<TonTransport | null> => {
    /**
     * library bug: calling requests multiplie times in a short time when app is not open will lead to inconsistent subscriptions cache inside library
     */
    if (tonTransport.transport instanceof TransportWebBLE) {
        return (await tonTransport.isAppOpen()) ? tonTransport : null;
    }

    return waitTonAppReady(
        tonTransport,
        async previous => {
            await closeTransport(previous.transport);
            if (signal?.aborted) {
                throw new Error('Ledger pairing aborted');
            }
            return connectLedger(transportType);
        },
        signal
    );
};

const closeTimeout = 500;

/**
 * On HID and WebUSB, transport.close() waits for the pending exchange, so it never settles when
 * a request is unanswered. After the limit the device is closed directly so it can be reopened.
 * On WebUSB this also aborts the pending exchange; on HID the exchange stays pending until the
 * next input report, which rejects it with a channel mismatch.
 */
const closeTransport = async (transport: Transport) => {
    try {
        await pTimeout(transport.close(), closeTimeout);
    } catch (err) {
        console.error(err);
        const device = (transport as Partial<TransportWebHID | TransportWebUSB>).device;
        await pTimeout(Promise.resolve(device?.close()), closeTimeout).catch(console.error);
    }
};

export const isTransportReady = (tonTransport: TonTransport) => {
    return (tonTransport.transport as TransportWebHID | TransportWebUSB).device.opened;
};

async function connectWebHID() {
    const [device] = await TransportWebHID.list();

    if (device) {
        if (device.opened) {
            return new TransportWebHID(device);
        } else {
            return TransportWebHID.open(device);
        }
    }

    return TransportWebHID.create();
}

async function connectWebUSB() {
    for (let i = 0; i < 10; i++) {
        const [device] = await TransportWebUSB.list();

        if (!device) {
            await TransportWebUSB.create();
            await wait(10);
            continue;
        }

        if (device.opened) {
            return (await TransportWebUSB.openConnected()) ?? (await TransportWebUSB.request());
        } else {
            return TransportWebUSB.open(device);
        }
    }

    throw new Error('Failed to connect to Ledger with USB');
}

async function connectWebBLE() {
    for (let i = 0; i < 10; i++) {
        try {
            return await TransportWebBLE.create();
        } catch (err) {
            console.error(err);
            await wait(100);
            continue;
        }
    }

    throw new Error('Failed to connect to Ledger with Bluetooth');
}

export async function cleanupTransport(transport: Transport) {
    if (transport instanceof TransportWebBLE) {
        await TransportWebBLE.disconnect(transport.id);
    }
}
