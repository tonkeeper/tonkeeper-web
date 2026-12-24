import type {
    DeviceSession,
    DeviceSessionInfo
} from '@tonkeeper/core/dist/service/chainkit/deviceAuthService';
import { sendBackground } from './backgroudService';

/** The main process owns the device session; the window only borrows its tokens. */
export class MainProcessDeviceSession implements DeviceSession {
    getAccessToken() {
        return sendBackground<string | null>({ king: 'device-session', call: 'access-token' });
    }

    getSessionInfo() {
        return sendBackground<DeviceSessionInfo | null>({
            king: 'device-session',
            call: 'session-info'
        });
    }

    getUserId() {
        return sendBackground<string>({ king: 'device-session', call: 'user-id' });
    }

    refreshToken(expiredToken: string) {
        return sendBackground<string | null>({
            king: 'device-session',
            call: 'refresh',
            expiredToken
        });
    }
}
