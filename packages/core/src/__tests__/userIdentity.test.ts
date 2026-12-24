/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { AppKey } from '../Keys';
import { IStorage } from '../Storage';
import { UserIdentityService } from '../user-identity';

const memoryStorage = (initial: Record<string, unknown> = {}) => {
    const data = new Map(Object.entries(initial));
    return {
        get: async (key: string) => data.get(key) ?? null,
        set: async (key: string, value: unknown) => {
            data.set(key, value);
            return value;
        },
        delete: async (key: string) => {
            data.delete(key);
            return null;
        }
    } as unknown as IStorage;
};

describe('UserIdentityService', () => {
    it('owes one install report to a new installation', async () => {
        const service = new UserIdentityService(memoryStorage());

        expect(await service.takeInstallPending()).toBe(true);
        expect(await service.takeInstallPending()).toBe(false);
    });

    it('owes none to an installation that already had a user id', async () => {
        const service = new UserIdentityService(memoryStorage({ [AppKey.USER_ID]: 'id' }));

        expect(await service.takeInstallPending()).toBe(false);
    });

    it('mints one user id for concurrent first calls', async () => {
        const service = new UserIdentityService(memoryStorage());

        const [first, second] = await Promise.all([
            service.getPersistentUserId(),
            service.getPersistentUserId()
        ]);

        expect(first).toBe(second);
    });

    it('reads the device id of the registered device', async () => {
        const service = new UserIdentityService(
            memoryStorage({ [AppKey.MULTICHAIN_DEVICE_TOKENS]: { deviceId: 'device' } })
        );

        expect(await service.getDeviceId()).toBe('device');
        expect(await new UserIdentityService(memoryStorage()).getDeviceId()).toBeUndefined();
    });
});
