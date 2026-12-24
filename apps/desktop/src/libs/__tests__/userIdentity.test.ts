import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import type { IStorage } from '@tonkeeper/core/dist/Storage';
import { getUserIdentityProps } from '@tonkeeper/uikit/dist/hooks/analytics/common';
import { assertRendererStorageKey } from '../../electron/rendererStorageKeys';

vi.mock('../backgroudService', () => ({ sendBackground: vi.fn() }));

import { sendBackground } from '../backgroudService';
import { DesktopUserIdentityService } from '../userIdentity';

const windowStorage = {
    get: async (key: string) =>
        assertRendererStorageKey(key) === AppKey.USER_ID ? 'install-1' : null
} as unknown as IStorage;

describe('analytics identity in the desktop window', () => {
    beforeEach(() => {
        vi.mocked(sendBackground).mockReset();
    });

    it('takes the device id from the main process', async () => {
        vi.mocked(sendBackground).mockResolvedValue('device-1');

        const props = await getUserIdentityProps(new DesktopUserIdentityService(windowStorage));

        expect(props).toMatchObject({ uuid_persistent: 'install-1', device_id: 'device-1' });
        expect(sendBackground).toHaveBeenCalledWith({
            king: 'device-session',
            call: 'device-id'
        });
    });

    it('still identifies the event when the device id cannot be read', async () => {
        vi.mocked(sendBackground).mockRejectedValue(new Error('unavailable'));

        const props = await getUserIdentityProps(new DesktopUserIdentityService(windowStorage));

        expect(props.uuid_persistent).toBe('install-1');
        expect(props).not.toHaveProperty('device_id');
    });
});
