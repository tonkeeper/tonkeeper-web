/**
 * What went wrong with the stored secrets, as one of a fixed set of values:
 *
 * - `secret_not_read`: a keychain item could not be read;
 * - `secret_not_saved`: a secret could not be written, or the write could not be confirmed;
 * - `secret_not_opened`: a stored secret does not open with the key;
 * - `keychain_unavailable`: the keychain could not be listed;
 * - `key_not_saved`: the key record could not be stored, so the password was not set or changed.
 */
export type KeychainProtectionError =
    | 'secret_not_read'
    | 'secret_not_saved'
    | 'secret_not_opened'
    | 'keychain_unavailable'
    | 'key_not_saved';

/**
 * The result of one operation on the stored secrets. It goes to analytics as
 * it is, so it holds a fixed value and nothing else: no entry name, no count,
 * no text.
 */
export type KeychainProtectionReport =
    | { outcome: 'done' }
    | { outcome: 'error'; error: KeychainProtectionError };

const MAX_WAITING_REPORTS = 20;

let waiting: KeychainProtectionReport[] = [];

export const reportProtectionDone = () => {
    waiting = [...waiting, { outcome: 'done' } as const].slice(-MAX_WAITING_REPORTS);
};

export const reportProtectionError = (error: KeychainProtectionError) => {
    waiting = [...waiting, { outcome: 'error', error } as const].slice(-MAX_WAITING_REPORTS);
};

/** Hands the reports over once: the caller sends them, so they are not kept. */
export const takeProtectionReports = (): KeychainProtectionReport[] => {
    const taken = waiting;
    waiting = [];
    return taken;
};
