import { systemPreferences } from 'electron';

/**
 * Lets a biometry check stand in for the password. The store decides where
 * the keychain key waits between checks.
 */
export interface BiometryKeyStore {
    isAvailable(): boolean;
    /** Returns an opaque record to pass back to `open`. */
    seal(key: string): Promise<string>;
    /** False when the record opens nothing until the key is sealed again. */
    canOpen(sealed: string): boolean;
    /** Shows the system biometry prompt and returns the key. */
    open(sealed: string, reason: string): Promise<string>;
}

/** The sealed record can no longer be opened, e.g. the enrolled fingerprints changed. */
export class BiometryKeyInvalidatedError extends Error {
    constructor() {
        super('Biometry key is no longer valid');
    }
}

const SESSION_RECORD = 'session';

/**
 * Keeps the key in this process only: it is never written anywhere, so
 * after a restart the password is needed once before biometry works again.
 */
const createSessionKeyStore = (): BiometryKeyStore => {
    let sessionKey: string | undefined;

    return {
        isAvailable: () => process.platform === 'darwin',
        seal: async key => {
            sessionKey = key;
            return SESSION_RECORD;
        },
        canOpen: sealed => sealed === SESSION_RECORD && sessionKey !== undefined,
        open: async (sealed, reason) => {
            if (sealed !== SESSION_RECORD || sessionKey === undefined) {
                throw new Error('Biometry needs the password first');
            }
            await systemPreferences.promptTouchID(reason);
            return sessionKey;
        }
    };
};

export const biometryKeyStore: BiometryKeyStore = createSessionKeyStore();
