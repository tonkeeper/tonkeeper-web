import { useContext, useEffect, useMemo, useRef, useState } from 'react';

import {
    PairingSession,
    toCameraBlocker,
    toLedgerBlocker,
    toLedgerModel
} from '@tonkeeper/core/dist/analytics/pairing';
import type { LedgerFoundDevice } from '@tonkeeper/core/dist/service/ledger/connector';

import { AddWalletContext } from '../../components/create/AddWalletContext';
import { cameraStatus$ } from '../../libs/cameraStatus';
import { useAnalyticsTrack } from './index';
import { useImportFlowAnalytics } from './wallet-flow';

/**
 * Import funnel of a hardware wallet pairing screen: the common import events, the first action
 * of the visit, and an exit report when the screen is left without a wallet added.
 */
export const usePairingAnalytics = (wallet_source: 'ledger' | 'signer' | 'keystone') => {
    const flow = useImportFlowAnalytics(wallet_source, 'single', 'menu');
    const { analyticsFrom } = useContext(AddWalletContext);
    const track = useAnalyticsTrack();
    const common = useRef({ wallet_mode: 'single' as const, wallet_source, from: analyticsFrom });
    const trackRef = useRef(track);
    trackRef.current = track;

    const [session] = useState(
        () =>
            new PairingSession({
                action: pairing_action =>
                    void trackRef.current({
                        eventName: 'wallet_import_pairing_action',
                        ...common.current,
                        pairing_action
                    }),
                exit: exit =>
                    void trackRef.current({
                        eventName: 'wallet_import_pairing_exit',
                        ...common.current,
                        ...exit
                    })
            })
    );

    useEffect(() => {
        session.enter();
        return () => session.leave();
    }, [session]);

    useEffect(
        () =>
            cameraStatus$.subscribe(({ error }) => {
                if (error) {
                    session.block(toCameraBlocker(error));
                } else {
                    session.action('camera_opened');
                }
            }),
        [session]
    );

    return useMemo(
        () => ({
            session,
            success: () => {
                session.importSucceeded();
                flow.success();
            },
            error: (error: unknown) => {
                flow.error(error);
                session.importFailed();
            },
            /** A failed device connection: the blocker it has set stays the exit reason. */
            connectionError: () => flow.error(new Error('Ledger connection failed'))
        }),
        [session, flow]
    );
};

let openSignerPairing: ReturnType<typeof usePairingAnalytics> | undefined;

/**
 * The Signer pairing screen that is mounted now. A Signer link that arrives over it completes
 * that visit instead of starting an import of its own.
 */
export const getOpenSignerPairing = () => openSignerPairing;

export const useSignerPairingAnalytics = () => {
    const pairing = usePairingAnalytics('signer');

    useEffect(() => {
        openSignerPairing = pairing;
        return () => {
            if (openSignerPairing === pairing) openSignerPairing = undefined;
        };
    }, [pairing]);

    return pairing;
};

/** The Ledger variant of {@link usePairingAnalytics}, fed by the device connection. */
export const useLedgerPairingAnalytics = () => {
    const pairing = usePairingAnalytics('ledger');
    const { analyticsFrom } = useContext(AddWalletContext);
    const track = useAnalyticsTrack();
    const { session } = pairing;

    const deviceEvents = useMemo(
        () => ({
            onSearchStarted: () => session.action('device_search_started'),
            onDeviceFound: (
                { deviceId, deviceModelId }: LedgerFoundDevice,
                connectionType: 'wire' | 'bluetooth'
            ) => {
                if (!session.foundDevice(deviceId)) return;
                void track({
                    eventName: 'wallet_import_ledger_device_found',
                    wallet_mode: 'single',
                    wallet_source: 'ledger',
                    from: analyticsFrom,
                    ledger_transport: connectionType === 'wire' ? 'usb' : 'bluetooth',
                    ledger_model: toLedgerModel(deviceModelId)
                });
            },
            onDeviceConnected: () => session.reach('connected'),
            onAppNotReady: () => session.block('error'),
            onConnectionFailed: (error: Error, connectionType: 'wire' | 'bluetooth') =>
                session.block(toLedgerBlocker(error, connectionType))
        }),
        [session, track, analyticsFrom]
    );

    return useMemo(() => ({ ...pairing, deviceEvents }), [pairing, deviceEvents]);
};
