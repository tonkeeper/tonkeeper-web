import { FC, useState } from 'react';
import { useTranslation } from '../../../hooks/translation';
import { Button, Modal } from '../../../primitives';
import { cn } from '../../../libs/css';
import { useActiveAccountQuery } from '../../../state/wallet';
import { TwoFAGuardState, useTwoFASecurityGuard } from '../../../state/two-fa';
import { WalletSwitcherSheet } from '../../../pages/home/multichain/wallets/WalletSwitcherSheet';
import { TWO_FA_ALERT_CONTENT } from './TwoFASecurityAlert';
import { RemoveTwoFAPluginConfirmNotification } from './RemoveTwoFAPluginConfirmNotification';
import { SupportSheet } from '../../../pages/home/multichain/settings/SupportSheet';

/**
 * Blocking states leave only two ways out of the modal: fix the wallet or switch to another one.
 * Settings are out of reach behind it, so the modal links to support itself.
 * The stale-entry state is not urgent and can be closed for the session.
 */
const BLOCKING: Record<TwoFAGuardState, boolean> = {
    foreign_removable: true,
    foreign_compromised: true,
    orphan_blocked: true,
    orphan_removable: false
};

const noop = () => {};

export const TwoFASecurityGuardModal: FC<{
    state: TwoFAGuardState;
    isOpen: boolean;
    onRemove: () => void;
    onSwitchWallet: () => void;
    onContactSupport: () => void;
    onLater: () => void;
}> = ({ state, isOpen, onRemove, onSwitchWallet, onContactSupport, onLater }) => {
    const { t } = useTranslation();
    const content = TWO_FA_ALERT_CONTENT[state];
    const blocking = BLOCKING[state];

    return (
        <Modal isOpen={isOpen} onClose={blocking ? noop : onLater} hideCloseButton={blocking}>
            {/* Without the close button the modal has no top bar and no top inset of its own. */}
            <div
                data-testid={`two-fa-guard-${state}`}
                className={cn('flex flex-col gap-6', blocking && 'pt-6')}
            >
                <div className="flex flex-col items-center gap-1 text-center">
                    <h2
                        className={cn(
                            'text-h2',
                            content.danger ? 'text-accentRed' : 'text-accentOrange'
                        )}
                    >
                        {t(content.title)}
                    </h2>
                    {content.description && (
                        <p className="text-body1 text-textSecondary">{t(content.description)}</p>
                    )}
                </div>
                <div className="flex flex-col gap-4">
                    {content.button && (
                        <Button
                            variant={content.danger ? 'primaryRed' : 'primaryBlue'}
                            size="large"
                            fullWidth
                            onClick={onRemove}
                        >
                            {t(content.button)}
                        </Button>
                    )}
                    {blocking ? (
                        <>
                            <Button
                                variant="secondary"
                                size="large"
                                fullWidth
                                onClick={onSwitchWallet}
                            >
                                {t('two_fa_security_switch_wallet_button')}
                            </Button>
                            <Button
                                variant="tertiary"
                                size="large"
                                fullWidth
                                onClick={onContactSupport}
                            >
                                {t('contact_support')}
                            </Button>
                        </>
                    ) : (
                        <Button variant="secondary" size="large" fullWidth onClick={onLater}>
                            {t('later')}
                        </Button>
                    )}
                </div>
            </div>
        </Modal>
    );
};

/** Mounted in every shell's legacy-account branch, next to the other app-wide modals. */
export const TwoFASecurityGuard: FC = () => {
    const { data: account } = useActiveAccountQuery();
    if (!account || (account.type !== 'mnemonic' && account.type !== 'mam')) {
        return null;
    }
    return <TwoFASecurityGuardContent key={account.activeTonWallet.id} />;
};

const TwoFASecurityGuardContent: FC = () => {
    const { t } = useTranslation();
    const { data } = useTwoFASecurityGuard();
    const [step, setStep] = useState<'alert' | 'remove' | 'switch' | 'support' | 'hidden'>('alert');

    if (!data || data === 'ok' || data === 'pending' || step === 'hidden') {
        return null;
    }

    const content = TWO_FA_ALERT_CONTENT[data];
    const blocking = BLOCKING[data];

    return (
        <>
            <TwoFASecurityGuardModal
                state={data}
                isOpen={step === 'alert'}
                onRemove={() => setStep('remove')}
                onSwitchWallet={() => setStep('switch')}
                onContactSupport={() => setStep('support')}
                onLater={() => setStep('hidden')}
            />
            {content.button && (
                <RemoveTwoFAPluginConfirmNotification
                    isOpen={step === 'remove'}
                    title={t(content.button)}
                    // A sent removal lands on chain only after a few seconds; until the next
                    // open of the wallet the modal stays hidden instead of asking again.
                    onClose={confirmed => setStep(confirmed ? 'hidden' : 'alert')}
                />
            )}
            {blocking && (
                <>
                    <WalletSwitcherSheet
                        isOpen={step === 'switch'}
                        onClose={() => setStep('alert')}
                    />
                    <SupportSheet isOpen={step === 'support'} onClose={() => setStep('alert')} />
                </>
            )}
        </>
    );
};
