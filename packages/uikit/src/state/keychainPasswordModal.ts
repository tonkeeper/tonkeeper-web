import { atom } from '@tonkeeper/core/dist/entries/atom';

/**
 * What the desktop keychain password modal has to show: `unknown` until it
 * has read the keychain state, `pending` while it has a step on screen,
 * `clear` when it has none. That modal cannot be put off, so a prompt that
 * opens by itself waits for `clear` instead of landing on top of it.
 */
export type KeychainPasswordModalState = 'unknown' | 'pending' | 'clear';

export const keychainPasswordModal$ = atom<KeychainPasswordModalState>('unknown');
