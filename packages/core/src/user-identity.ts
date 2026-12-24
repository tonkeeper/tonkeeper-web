import { IStorage } from './Storage';
import { AppKey } from './Keys';
import { v4 as uuidv4 } from 'uuid';

const DEFAULT_SESSION_ID_LIFETIME = 1000 * 60 * 60 * 24; // 1 day

export interface UserIdentity {
    getFirebaseUserId?: () => Promise<string>;
    /** The Total Auth device id; undefined until the install has registered a device. */
    getDeviceId?: () => Promise<string | undefined>;
    getPersistentUserId: () => Promise<string>;
    getSessionId: () => Promise<string>;
    /** True once per installation: on the first call after its user id was minted. */
    takeInstallPending?: () => Promise<boolean>;
}

export class UserIdentityService implements UserIdentity {
    constructor(
        private readonly storage: IStorage,
        private readonly sessionIdLifetime = DEFAULT_SESSION_ID_LIFETIME
    ) {}

    private sessionId = this.newSessionId();

    private lastTouched = new Date();

    private creatingUserId: Promise<string> | undefined;

    public async getSessionId(): Promise<string> {
        const now = new Date();
        const diffInMs = now.getTime() - this.lastTouched.getTime();
        const diffInSec = Math.floor(diffInMs / 1000);
        if (diffInSec > this.sessionIdLifetime) {
            this.sessionId = this.newSessionId();
        }
        this.lastTouched = now;

        return this.sessionId;
    }

    public async getPersistentUserId(): Promise<string> {
        const userId = await this.storage.get<string>(AppKey.USER_ID);
        if (userId) {
            return userId;
        }
        this.creatingUserId ??= this.createUserId().finally(() => {
            this.creatingUserId = undefined;
        });
        return this.creatingUserId;
    }

    public async getDeviceId(): Promise<string | undefined> {
        const tokens = await this.storage.get<{ deviceId?: string }>(
            AppKey.MULTICHAIN_DEVICE_TOKENS
        );
        return tokens?.deviceId || undefined;
    }

    public async takeInstallPending(): Promise<boolean> {
        await this.getPersistentUserId();
        const pending = await this.storage.get<boolean>(AppKey.INSTALL_APP_PENDING);
        if (!pending) return false;
        await this.storage.delete(AppKey.INSTALL_APP_PENDING);
        return true;
    }

    private async createUserId(): Promise<string> {
        const newUserId = uuidv4();
        // The flag goes first: whoever sees the user id must also see the flag.
        if (!(await this.storage.get<boolean>(AppKey.INSTALL_APP_REPORTED))) {
            await this.storage.set(AppKey.INSTALL_APP_PENDING, true);
        }
        await this.storage.set(AppKey.USER_ID, newUserId);
        return newUserId;
    }

    private newSessionId(): string {
        const epochInSeconds = Math.floor(Date.now() / 1000).toString();
        const random = Math.floor(Math.random() * 100000000)
            .toString()
            .padStart(8, '0');

        return epochInSeconds + random;
    }
}
