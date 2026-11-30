/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Sent by the desktop app only. The desktop app keeps wallet secrets in the OS keychain and protects them with the app password. This event reports how an operation on those stored secrets ended, so the share of installs with a problem, and the kind of problem, can be seen without a user report.
 * `done` is sent once per pass that protected at least one secret: after the first password is set, or after the first password check that follows an update from a version that stored the secrets differently. A pass that finds every secret protected already is the usual state and sends nothing.
 * `error` is sent each time an operation fails: while protecting the secrets, while a wallet is added, when the password is set or changed, or when a secret is read. The app repeats an unfinished pass at every later password check, and at a Touch ID check that follows a password check in the same app run. A secret that does not open fails on every read, so one install can send the same error many times: count users, not events.
 * The event carries no counts, no wallet or secret identifiers and no error text.
 *
 */
export type KeychainProtectionSchema = {
    eventName: string;
    /**
     * `done` - the pass protected the stored secrets and left none behind. `error` - the operation failed; `error_type` names the kind.
     *
     */
    outcome: 'done' | 'error';
    /**
     * Set only with `outcome = error`.
     * - `secret_not_read` - the OS keychain returned an item that the app
     * could not read; the secret stays as it was and the pass is
     * repeated later
     * - `secret_not_saved` - a secret could not be written to the OS
     * keychain, or the write could not be confirmed; the entry keeps
     * what it held before
     * - `secret_not_opened` - a stored secret does not open with the key
     * of this install; the wallet cannot sign until it is imported again
     * - `keychain_unavailable` - the OS keychain could not be listed;
     * nothing changed
     * - `key_not_saved` - the record that the password opens could not be
     * stored; the password was not set or changed
     *
     */
    error_type?: 'secret_not_read' | 'secret_not_saved' | 'secret_not_opened' | 'keychain_unavailable' | 'key_not_saved';
};

