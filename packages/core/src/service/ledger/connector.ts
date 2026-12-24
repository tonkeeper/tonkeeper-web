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

export interface LedgerFoundDevice {
    deviceId: string;
    /** Unknown for a Bluetooth device until it is opened. */
    deviceModelId?: string;
}

export interface LedgerSearchEvents {
    /** The search runs, so the transport permission is granted. May fire more than once. */
    onSearchStarted?: () => void;
    /** A device is picked and not yet opened. May fire more than once. */
    onDeviceFound?: (device: LedgerFoundDevice) => void;
}

export const connectLedger = async (
    transportType: 'wire' | 'bluetooth',
    events: LedgerSearchEvents = {},
    signal?: AbortSignal
) => {
    let transport: Transport;

    if (transportType === 'wire') {
        if (await TransportWebHID.isSupported()) {
            transport = await connectWebHID(events);
        } else if (await TransportWebUSB.isSupported()) {
            transport = await connectWebUSB(events);
        } else {
            throw new Error('Ledger is not supported');
        }
    } else if (transportType === 'bluetooth') {
        if (await TransportWebBLE.isSupported()) {
            transport = await connectWebBLE(events, signal);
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

type DeviceSelection<D> = {
    descriptor: D;
    deviceModel?: { id: string } | null;
};

/** The first half of `Transport.create()`: a permitted or newly picked device, not yet opened. */
function selectDevice<D>(
    listen: (observer: {
        next: (event: DeviceSelection<D>) => void;
        error: (error: unknown) => void;
        complete: () => void;
    }) => unknown
) {
    return new Promise<DeviceSelection<D>>((resolve, reject) => {
        listen({ next: resolve, error: reject, complete: () => undefined });
    });
}

function reportDevice(events: LedgerSearchEvents, device: LedgerFoundDevice) {
    events.onSearchStarted?.();
    events.onDeviceFound?.(device);
}

/** The low byte of `productId` changes with the USB interfaces of the app open on the device. */
const usbDeviceKey = (productId: number, deviceModelId: string | undefined) =>
    deviceModelId ?? String(productId >> 8);

async function connectWebHID(events: LedgerSearchEvents) {
    const { descriptor, deviceModel } = await selectDevice(TransportWebHID.listen);
    reportDevice(events, {
        deviceId: usbDeviceKey(descriptor.productId, deviceModel?.id),
        deviceModelId: deviceModel?.id
    });

    if (descriptor.opened) {
        return new TransportWebHID(descriptor);
    }

    return TransportWebHID.open(descriptor);
}

async function connectWebUSB(events: LedgerSearchEvents) {
    for (let i = 0; i < 10; i++) {
        const [device] = await TransportWebUSB.list();
        const { descriptor, deviceModel } = await selectDevice(TransportWebUSB.listen);
        reportDevice(events, {
            deviceId: usbDeviceKey(descriptor.productId, deviceModel?.id),
            deviceModelId: deviceModel?.id
        });

        if (!device) {
            await TransportWebUSB.open(descriptor);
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

type BluetoothDeviceDescriptor = Exclude<Parameters<typeof TransportWebBLE.open>[0], string>;

/**
 * The native Bluetooth bridge emits `scanstarted` once a scan runs. A browser has no such event,
 * so there the search is reported only with the device picked.
 */
type ScanEventSource = Record<
    'addEventListener' | 'removeEventListener',
    (type: 'scanstarted', listener: () => void) => unknown
>;

async function connectWebBLE(events: LedgerSearchEvents, signal?: AbortSignal) {
    const { bluetooth } = navigator as unknown as { bluetooth: ScanEventSource };
    const onScanStarted = () => events.onSearchStarted?.();
    await bluetooth.addEventListener('scanstarted', onScanStarted);

    const throwIfAborted = () => {
        if (signal?.aborted) {
            throw new Error('Ledger pairing aborted');
        }
    };

    try {
        let lastError: unknown;
        for (let i = 0; i < 10; i++) {
            throwIfAborted();
            try {
                const { descriptor } = await selectDevice<BluetoothDeviceDescriptor>(
                    TransportWebBLE.listen
                );
                throwIfAborted();
                reportDevice(events, { deviceId: descriptor.id });
                return await TransportWebBLE.open(descriptor);
            } catch (err) {
                console.error(err);
                lastError = err;
                await wait(100);
                continue;
            }
        }

        throw Object.assign(new Error('Failed to connect to Ledger with Bluetooth'), {
            cause: lastError
        });
    } finally {
        await bluetooth.removeEventListener('scanstarted', onScanStarted);
    }
}

export async function cleanupTransport(transport: Transport) {
    if (transport instanceof TransportWebBLE) {
        await TransportWebBLE.disconnect(transport.id);
    }
}
