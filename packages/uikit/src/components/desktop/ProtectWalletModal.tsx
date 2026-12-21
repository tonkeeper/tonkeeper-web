import { useMutation } from '@tanstack/react-query';
import { FC, useEffect, useMemo, useState } from 'react';

import { KeychainSecurity } from '@tonkeeper/core/dist/AppSdk';
import { isPaidActiveSubscription } from '@tonkeeper/core/dist/entries/pro';
import { Account, AccountSecret } from '@tonkeeper/core/dist/entries/account';
import { atom } from '@tonkeeper/core/dist/entries/atom';
import { UserCancelledError } from '@tonkeeper/core/dist/errors/UserCancelledError';

import { useAppSdk, useAppTargetEnv } from '../../hooks/appSdk';
import { useToastMutationError } from '../../hooks/useNotification';
import { useTranslation } from '../../hooks/translation';
import IcLock128 from '../../icons/components/IcLock128';
import IcTrashBin28 from '../../icons/components/IcTrashBin28';
import { useAtomValue } from '../../libs/useAtom';
import { BackupAcknowledgeRow } from '../../pages/home/multichain/settings/BackupAcknowledgeRow';
import { ProSubscriptionWarning } from '../../pages/home/multichain/settings/ProSubscriptionWarning';
import { SettingsBackupView } from '../../pages/home/multichain/settings/SettingsBackupPage';
import { Button } from '../../primitives';
import { Modal } from '../../primitives/Modal';
import {
    keychainPasswordModal$,
    KeychainPasswordModalState
} from '../../state/keychainPasswordModal';
import { getAccountSecret } from '../../state/mnemonic';
import { useCanPromptTouchId } from '../../state/password';
import { useProState } from '../../state/pro';
import { keychainStoreKeyOf, useAccountsStateQuery, useMutateDeleteAll } from '../../state/wallet';
import { CreateForm } from '../create/PasswordStep';

interface PasswordRequest {
    resolve: () => void;
    reject: (reason: unknown) => void;
}

const requests$ = atom<PasswordRequest[]>([]);

/**
 * Asks the user to create the keychain password and resolves once it is
 * set. Called by the desktop keychain when a secret is about to be stored
 * and there is no password to seal it with yet.
 */
export const requestKeychainPassword = () =>
    new Promise<void>((resolve, reject) => {
        requests$.next([...requests$.value, { resolve, reject }]);
    });

const settle = (settleOne: (request: PasswordRequest) => void) => {
    const pending = requests$.value;
    if (pending.length === 0) return;
    requests$.next([]);
    pending.forEach(settleOne);
};

const securityNotLoaded$ = atom<KeychainSecurity | undefined>(undefined);

/** One account per stored secret: accounts of one seed share their keychain entry. */
const accountsToBackUp = (accounts: Account[] | undefined) => {
    const byKey = new Map<string, Account>();
    for (const account of accounts ?? []) {
        const key = keychainStoreKeyOf(account);
        if (key && !byKey.has(key)) {
            byKey.set(key, account);
        }
    }
    return [...byKey.values()];
};

/**
 * Shown right after the password is set for wallets that already existed:
 * from now on a forgotten password leaves the recovery phrase as the only
 * way back in, so each phrase is offered for a last look.
 */
const BackupStep: FC<{
    accounts: Account[];
    revealed: AccountSecret | undefined;
    onReveal: (secret: AccountSecret) => void;
    onDone: () => void;
}> = ({ accounts, revealed, onReveal, onDone }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const toastError = useToastMutationError();

    // Plain state, not a query or mutation: their caches would keep the
    // secret after this screen is gone.
    const [revealingId, setRevealingId] = useState<string>();
    const isLoading = revealingId !== undefined;

    const reveal = async (accountId: string) => {
        setRevealingId(accountId);
        try {
            onReveal(await getAccountSecret(sdk, accountId));
        } catch (e) {
            toastError(e);
        } finally {
            setRevealingId(undefined);
        }
    };

    if (revealed?.type === 'mnemonic') {
        return <SettingsBackupView mnemonic={revealed.mnemonic} />;
    }
    if (revealed) {
        return (
            <div className="select-text break-all px-4 pb-4 text-center font-mono text-body2 text-textPrimary">
                {revealed.sk}
            </div>
        );
    }

    return (
        <>
            <div className="flex flex-col gap-1 px-4 pb-4 pt-4 text-center text-balance">
                <h2 className="text-h2 text-textPrimary">{t('protect_wallet_backup_title')}</h2>
                <p className="text-body1 text-textSecondary">
                    {t('protect_wallet_backup_description')}
                </p>
            </div>
            <div className="flex flex-col overflow-hidden rounded-2xl bg-backgroundContent">
                {accounts.map(account => (
                    <div
                        key={account.id}
                        className="flex items-center justify-between gap-4 border-0 border-b border-solid border-separatorCommon px-4 py-3 last:border-b-0"
                    >
                        <span className="min-w-0 truncate text-label1 text-textPrimary">
                            {account.name}
                        </span>
                        <Button
                            variant="secondary"
                            size="small"
                            loading={revealingId === account.id}
                            disabled={isLoading}
                            onClick={() => reveal(account.id)}
                        >
                            {t('protect_wallet_backup_show')}
                        </Button>
                    </div>
                ))}
            </div>
            <div className="pt-4">
                <Button
                    variant="primaryBlue"
                    size="large"
                    fullWidth
                    disabled={isLoading}
                    onClick={onDone}
                >
                    {t('protect_wallet_backup_done')}
                </Button>
            </div>
        </>
    );
};

type Step = 'password' | 'backup' | 'finish';

/**
 * Desktop keeps wallet secrets sealed with the keychain password, so the
 * password is not optional there. This modal has no way out while secrets
 * are stored without one; when it was opened for a wallet that is only
 * being added, closing it cancels that wallet instead.
 *
 * A password alone does not mean the secrets are sealed: the keychain can
 * refuse a read or a write, the app can quit in the middle, and a password
 * set by an earlier version has sealed nothing yet. While the keychain
 * reports that state, the modal asks for the password, whose check repeats
 * the work, and cannot be put off. Only a check that went through and still
 * left work behind lets the user go on: that is a keychain that refuses, which
 * another password entry does not fix. The modal then returns on every start
 * until nothing is left.
 *
 * A tablet user may not know the password that an earlier version made
 * optional, and the modal keeps the settings out of reach. So the tablet
 * offers to sign out of all wallets from here; they come back with their
 * recovery phrases. A user who can replace the password after a biometry
 * check gets only that way.
 */
export const ProtectWalletModal: FC<{ locked?: boolean }> = ({ locked = false }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const toastError = useToastMutationError();

    const security = useAtomValue(sdk.keychain?.security ?? securityNotLoaded$);
    const requests = useAtomValue(requests$);
    const { data: accounts } = useAccountsStateQuery();
    const { data: canPromptTouchId } = useCanPromptTouchId();
    // Only desktop forgets the biometry key on restart, which its texts explain.
    const isDesktop = useAppTargetEnv() === 'desktop';
    const showTouchIdNote = !!canPromptTouchId && isDesktop;
    const backupAccounts = useMemo(() => accountsToBackUp(accounts), [accounts]);

    const encryptionPending = !!security?.encryptionPending;
    const hasPassword = !!security?.password;
    // The keychain can hold secrets of accounts that no longer exist, and
    // its listing can fail, so either source counts.
    const hasStoredSecrets = (!hasPassword && encryptionPending) || backupAccounts.length > 0;
    const isRequested = requests.length > 0;
    const needsPassword = !!security && !hasPassword && (hasStoredSecrets || isRequested);

    const [introPassed, setIntroPassed] = useState(false);
    const [backupOffered, setBackupOffered] = useState(false);
    const [revealed, setRevealed] = useState<AccountSecret>();
    const [finishPostponed, setFinishPostponed] = useState(false);
    const [finishTried, setFinishTried] = useState(false);
    const canPostponeFinish = finishTried;
    const canSignOutAll = !isDesktop;
    const [signingOut, setSigningOut] = useState(false);
    const [backupConfirmed, setBackupConfirmed] = useState(false);
    const { mutate: signOutAll, isLoading: isSigningOut } = useMutateDeleteAll();
    const { data: subscription } = useProState();
    const [isFinishing, setIsFinishing] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [confirmingReset, setConfirmingReset] = useState(false);
    const showIntro = hasStoredSecrets && !introPassed;
    const needsFinish = hasPassword && encryptionPending && !finishPostponed;

    useEffect(() => {
        if (hasPassword) {
            settle(request => request.resolve());
        }
    }, [hasPassword, isRequested]);

    const { mutate: setPassword, isLoading } = useMutation(
        (password: string) => sdk.keychain!.updatePassword(password),
        {
            onSuccess: () => setBackupOffered(backupAccounts.length > 0),
            onError: toastError
        }
    );

    // Saving counts as the password step: the password lands in the security
    // state a moment before the next step is decided.
    const currentStep = (): Step | undefined => {
        if (backupOffered) return 'backup';
        if (needsFinish) return 'finish';
        if (needsPassword || isLoading) return 'password';
        return undefined;
    };
    const openStep = currentStep();
    // The modal keeps its last step on screen while it animates out.
    const [lastStep, setLastStep] = useState<Step>('password');
    useEffect(() => {
        if (openStep) {
            setLastStep(openStep);
        }
    }, [openStep]);
    const step = openStep ?? lastStep;
    const isOpen = !locked && openStep !== undefined;

    let modalState: KeychainPasswordModalState = 'unknown';
    if (security) {
        modalState = openStep !== undefined ? 'pending' : 'clear';
    }
    useEffect(() => {
        keychainPasswordModal$.next(modalState);
    }, [modalState]);
    useEffect(() => () => keychainPasswordModal$.next('unknown'), []);

    const canResetWithBiometry =
        !!security?.passwordResetWithBiometry &&
        !!canPromptTouchId &&
        !!sdk.keychain?.confirmPasswordResetWithBiometry &&
        !!sdk.keychain?.resetPasswordWithBiometry;

    // Touch ID comes first: the form for the new password opens only after it.
    const startReset = async () => {
        setConfirmingReset(true);
        try {
            await sdk.keychain!.confirmPasswordResetWithBiometry!();
            setResetting(true);
        } catch (e) {
            toastError(e);
        } finally {
            setConfirmingReset(false);
        }
    };

    const { mutate: resetWithBiometry, isLoading: isResetting } = useMutation(
        (password: string) => sdk.keychain!.resetPasswordWithBiometry!(password),
        {
            onSuccess: () => {
                setResetting(false);
                // The user who forgot the password may rely on these phrases now.
                setBackupOffered(backupAccounts.length > 0);
            },
            onError: e => {
                // The Touch ID check is used up by any attempt; a new one starts over.
                setResetting(false);
                toastError(e);
            }
        }
    );

    const finish = async () => {
        setIsFinishing(true);
        try {
            // The check itself repeats the sealing; what the keychain still
            // reports after it could not be sealed this time either.
            await sdk.keychain!.securityCheck('password');
            setFinishTried(true);
        } catch (e) {
            toastError(e);
        } finally {
            setIsFinishing(false);
        }
    };

    const onClose = () => {
        if (step === 'finish') {
            if (canPostponeFinish && !isFinishing && !resetting && !signingOut) {
                setFinishPostponed(true);
            }
            return;
        }
        if (step === 'backup' || hasStoredSecrets || isLoading) return;
        settle(request => request.reject(new UserCancelledError('Password setup cancelled')));
    };

    const afterClose = () => {
        setIntroPassed(false);
        setRevealed(undefined);
        setFinishTried(false);
        setResetting(false);
        setSigningOut(false);
        setBackupConfirmed(false);
    };

    if (step === 'backup') {
        return (
            <Modal
                isOpen={isOpen}
                onClose={onClose}
                afterClose={afterClose}
                hideCloseButton
                onBack={revealed ? () => setRevealed(undefined) : undefined}
            >
                <BackupStep
                    accounts={backupAccounts}
                    revealed={revealed}
                    onReveal={setRevealed}
                    onDone={() => {
                        setRevealed(undefined);
                        setBackupOffered(false);
                    }}
                />
            </Modal>
        );
    }

    if (step === 'finish' && resetting) {
        return (
            <Modal
                isOpen={isOpen}
                onClose={onClose}
                afterClose={afterClose}
                hideCloseButton
                onBack={isResetting ? undefined : () => setResetting(false)}
            >
                <CreateForm
                    onSubmit={resetWithBiometry}
                    isLoading={isResetting}
                    note={t(
                        isDesktop
                            ? 'protect_wallet_new_password_note'
                            : 'protect_wallet_new_password_note_biometry'
                    )}
                />
            </Modal>
        );
    }

    if (step === 'finish' && signingOut) {
        return (
            <Modal
                isOpen={isOpen}
                onClose={onClose}
                afterClose={afterClose}
                hideCloseButton
                onBack={
                    isSigningOut
                        ? undefined
                        : () => {
                              setSigningOut(false);
                              setBackupConfirmed(false);
                          }
                }
            >
                <div className="flex flex-col items-center pb-6 text-center">
                    <IcTrashBin28 className="size-[84px] text-accentRed" />
                    <h2 className="px-4 pt-3 text-balance text-h2 text-textPrimary">
                        {t('protect_wallet_forgot_sign_out_title')}
                    </h2>
                    <p className="px-4 pt-1 text-balance text-body1 text-textSecondary">
                        {t('protect_wallet_forgot_sign_out_description')}
                    </p>
                </div>
                {isPaidActiveSubscription(subscription) && (
                    <ProSubscriptionWarning text={t('deleting_wallets_warning')} />
                )}
                <BackupAcknowledgeRow checked={backupConfirmed} onChange={setBackupConfirmed} />
                <div className="flex flex-col gap-4 pt-4">
                    <Button
                        variant="destructive"
                        size="large"
                        fullWidth
                        disabled={!backupConfirmed}
                        loading={isSigningOut}
                        onClick={() => signOutAll()}
                    >
                        {t('preferences_aside_sign_out_all')}
                    </Button>
                </div>
            </Modal>
        );
    }

    if (step === 'finish') {
        return (
            <Modal isOpen={isOpen} onClose={onClose} afterClose={afterClose} hideCloseButton>
                <div className="flex flex-col items-center pt-4 text-center">
                    <IcLock128 className="mb-4 size-32 text-iconPrimary" />
                    <div className="flex flex-col gap-1 px-4 pb-4 text-balance">
                        <h2 className="text-h2 text-textPrimary">{t('protect_wallet_title')}</h2>
                        <p className="text-body1 text-textSecondary">
                            {t(
                                finishTried
                                    ? 'protect_wallet_finish_failed'
                                    : 'protect_wallet_finish_description'
                            )}
                        </p>
                    </div>
                </div>
                <div className="flex flex-col gap-4 pt-4">
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        loading={isFinishing}
                        disabled={confirmingReset}
                        onClick={finish}
                    >
                        {t('enter_password')}
                    </Button>
                    {canPostponeFinish && (
                        <Button
                            variant="secondary"
                            size="large"
                            fullWidth
                            disabled={isFinishing}
                            onClick={() => setFinishPostponed(true)}
                        >
                            {t('later')}
                        </Button>
                    )}
                    {canResetWithBiometry && (
                        <Button
                            variant="tertiary"
                            size="large"
                            fullWidth
                            disabled={isFinishing}
                            loading={confirmingReset}
                            onClick={startReset}
                        >
                            {t(
                                isDesktop
                                    ? 'protect_wallet_forgot_password'
                                    : 'protect_wallet_forgot_password_biometry'
                            )}
                        </Button>
                    )}
                    {canSignOutAll && !canResetWithBiometry && (
                        <Button
                            variant="tertiary"
                            size="large"
                            fullWidth
                            disabled={isFinishing || confirmingReset}
                            onClick={() => setSigningOut(true)}
                        >
                            {t('protect_wallet_forgot_sign_out')}
                        </Button>
                    )}
                </div>
            </Modal>
        );
    }

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            afterClose={afterClose}
            hideCloseButton={hasStoredSecrets}
            onBack={hasStoredSecrets && !showIntro ? () => setIntroPassed(false) : undefined}
        >
            {showIntro ? (
                <>
                    <div className="flex flex-col items-center pt-4 text-center">
                        <IcLock128 className="mb-4 size-32 text-iconPrimary" />
                        <div className="flex flex-col gap-1 px-4 pb-4 text-balance">
                            <h2 className="text-h2 text-textPrimary">
                                {t('protect_wallet_title')}
                            </h2>
                            <p className="text-body1 text-textSecondary">
                                {t('protect_wallet_description')}
                            </p>
                            {showTouchIdNote && (
                                <p className="pt-2 text-body2 text-textSecondary">
                                    {t('protect_wallet_touch_id_note')}
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="pt-4">
                        <Button
                            variant="primaryBlue"
                            size="large"
                            fullWidth
                            onClick={() => setIntroPassed(true)}
                        >
                            {t('protect_wallet_set_password')}
                        </Button>
                    </div>
                </>
            ) : (
                <CreateForm onSubmit={setPassword} isLoading={isLoading} />
            )}
        </Modal>
    );
};
