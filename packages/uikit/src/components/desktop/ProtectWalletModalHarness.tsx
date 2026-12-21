import { FC, ReactNode, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
    IKeychainService,
    KeychainSecurity,
    MockAppSdk,
    TargetEnv
} from '@tonkeeper/core/dist/AppSdk';
import { atom } from '@tonkeeper/core/dist/entries/atom';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { MemoryStorage } from '@tonkeeper/core/dist/Storage';

import { buildActiveMultichainAccount } from '../../../playwright/multichainAccountFixture';
import { AppSdkContext } from '../../hooks/appSdk';
import { QueryKey } from '../../libs/queryKey';
import { requestKeychainPassword } from './ProtectWalletModal';

/**
 * CT mount wrapper: an sdk with a keychain whose security state the test
 * picks, and optionally no stored wallets, so each way the modal opens can
 * be mounted.
 *
 * Lives outside the `*.ct.tsx` file because Playwright's static
 * mount-loader can't resolve components defined in the test file itself.
 */
export const KeychainProfileHarness: FC<{
    security: KeychainSecurity;
    withStoredWallet?: boolean;
    onPassword?: (password: string) => void;
    onCheck?: () => void;
    /** Whether a password check leaves nothing waiting to be sealed. */
    checkSealsAll?: boolean;
    /** The machine can prompt Touch ID. */
    touchId?: boolean;
    onReset?: (password: string) => void;
    /** What the Touch ID check for a reset does: pass (default) or fail. */
    resetCheck?: 'pass' | 'fail';
    onResetCheck?: () => void;
    /** The modal words and gates its steps for desktop unless told otherwise. */
    targetEnv?: TargetEnv;
    children: ReactNode;
}> = ({
    security,
    withStoredWallet = true,
    onPassword,
    onCheck,
    checkSealsAll,
    touchId,
    onReset,
    resetCheck = 'pass',
    onResetCheck,
    targetEnv = 'desktop',
    children
}) => {
    const queryClient = useQueryClient();
    const [sdk] = useState(() => {
        const nextSdk = new MockAppSdk();
        (nextSdk as { targetEnv: TargetEnv }).targetEnv = targetEnv;
        const security$ = atom<KeychainSecurity | undefined>(security);
        nextSdk.keychain = {
            security: security$,
            updatePassword: async (password: string) => {
                onPassword?.(password);
                security$.next({ password: true });
            },
            securityCheck: async () => {
                onCheck?.();
                if (checkSealsAll) {
                    security$.next({ password: true });
                }
            },
            confirmPasswordResetWithBiometry: async () => {
                onResetCheck?.();
                if (resetCheck === 'fail') {
                    throw new Error('Touch ID was cancelled');
                }
            },
            resetPasswordWithBiometry: async (password: string) => {
                onReset?.(password);
                security$.next({ password: true, biometry: true });
            }
        } as unknown as IKeychainService;
        if (touchId) {
            nextSdk.biometry = { canPrompt: async () => true, prompt: async () => undefined };
        }

        const account = buildActiveMultichainAccount();
        const accounts = withStoredWallet ? [account] : [];
        // MemoryStorage is sync under its async API — seed the map so the
        // first render already sees the chosen accounts.
        const memory = nextSdk.storage as MemoryStorage;
        memory.storage[AppKey.ACCOUNTS] = accounts;
        queryClient.setQueryData([QueryKey.account, QueryKey.wallets], accounts);
        return nextSdk;
    });

    return <AppSdkContext.Provider value={sdk}>{children}</AppSdkContext.Provider>;
};

export const RequestPasswordButton: FC<{ onSettled: (result: string) => void }> = ({
    onSettled
}) => (
    <button
        type="button"
        onClick={() =>
            requestKeychainPassword().then(
                () => onSettled('set'),
                () => onSettled('cancelled')
            )
        }
    >
        Add wallet
    </button>
);
