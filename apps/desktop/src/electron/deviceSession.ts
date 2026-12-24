import {
    DeviceAuthService,
    WEB_PUSH_APP_ID
} from '@tonkeeper/core/dist/service/chainkit/deviceAuthService';
import { setMultichainAuthSession } from '@tonkeeper/core/dist/service/chainkit/multichainApiAuth';
import { applyMultichainEndpoints } from '@tonkeeper/core/dist/service/multichainEndpoints';
import { net } from 'electron';
import type { DeviceSessionCall } from '../libs/message';
import { mainStorage } from './storageService';

/**
 * Requests of the main process go through Chromium's network stack, like the window's: it
 * follows the system proxy and the root certificates the user installed.
 */
export const mainFetch: typeof fetch = (input, init) =>
    net.fetch(input as string | Request, init) as Promise<Response>;

/**
 * The install's only device session. The window asks it for tokens over IPC, and the
 * notification socket keeps working from here after the window is closed.
 */
export const deviceSession = new DeviceAuthService(
    mainStorage,
    {
        platform: 'desktop',
        appId: WEB_PUSH_APP_ID,
        clientVersion: __APP_VERSION__
    },
    mainFetch
);

setMultichainAuthSession(deviceSession);

const ENDPOINTS_KEY = 'main_multichain_endpoints';

export interface MultichainEndpoints {
    domain?: string;
    realtime?: string;
}

const DEFAULT_REALTIME_URL = 'wss://app.geo.tonkeeper.com/connection/websocket';

let realtimeUrl = DEFAULT_REALTIME_URL;

let realtimeUrlListener: () => void = () => undefined;

export const onRealtimeUrlChange = (listener: () => void) => {
    realtimeUrlListener = listener;
};

const isWebSocketUrl = (value: unknown): value is string => {
    if (typeof value !== 'string') return false;
    try {
        return new URL(value).protocol === 'wss:';
    } catch {
        return false;
    }
};

const apply = (endpoints: MultichainEndpoints) => {
    applyMultichainEndpoints({
        multichain: typeof endpoints.domain === 'string' ? { domain: endpoints.domain } : undefined
    });
    const next = isWebSocketUrl(endpoints.realtime) ? endpoints.realtime : DEFAULT_REALTIME_URL;
    if (next !== realtimeUrl) {
        realtimeUrl = next;
        realtimeUrlListener();
    }
};

/** The boot config's hosts, kept so a start without a window talks to the same backend. */
export const loadMultichainEndpoints = async () => {
    const stored = await mainStorage.get<MultichainEndpoints>(ENDPOINTS_KEY);
    if (stored) apply(stored);
};

export const setMultichainEndpoints = async (endpoints: MultichainEndpoints) => {
    const value = {
        domain: typeof endpoints.domain === 'string' ? endpoints.domain : undefined,
        realtime: typeof endpoints.realtime === 'string' ? endpoints.realtime : undefined
    };
    apply(value);
    await mainStorage.set(ENDPOINTS_KEY, value);
};

export const multichainRealtimeUrl = () => realtimeUrl;

export const handleDeviceSessionCall = (call: DeviceSessionCall, expiredToken?: unknown) => {
    switch (call) {
        case 'access-token':
            return deviceSession.getAccessToken();
        case 'session-info':
            return deviceSession.getSessionInfo();
        case 'user-id':
            return deviceSession.getUserId();
        case 'device-id':
            return deviceSession.getDeviceId();
        case 'refresh':
            if (typeof expiredToken !== 'string') {
                throw new Error('Invalid token');
            }
            return deviceSession.refreshToken(expiredToken);
        default:
            throw new Error('Unknown device session call');
    }
};
