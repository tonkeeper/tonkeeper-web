import { UserIdentityService } from '@tonkeeper/core/dist/user-identity';
import { sendBackground } from './backgroudService';

/** The window cannot read the stored device tokens, so the main process hands out the device id. */
export class DesktopUserIdentityService extends UserIdentityService {
    public async getDeviceId(): Promise<string | undefined> {
        return sendBackground<string | undefined>({ king: 'device-session', call: 'device-id' });
    }
}
