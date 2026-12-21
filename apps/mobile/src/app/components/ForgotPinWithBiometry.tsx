import { FC, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppSdk } from '@tonkeeper/uikit/dist/hooks/appSdk';
import { useToastMutationError } from '@tonkeeper/uikit/dist/hooks/useNotification';
import { useKeychainSecuritySettings } from '@tonkeeper/uikit/dist/state/password';
import { MobileProPin } from '@tonkeeper/uikit/dist/components/mobile-pro/pin/MobileProPin';
import { Button } from '@tonkeeper/uikit/dist/primitives';

/**
 * A PIN of an earlier version guards secrets that biometry alone used to
 * open, and the first PIN check seals them. A user who relied on biometry
 * and forgot the PIN sets a new one after a biometry check instead.
 */
export const ForgotPinWithBiometry: FC<{ onReset: () => void }> = ({ onReset }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const toastError = useToastMutationError();
    const { passwordResetWithBiometry } = useKeychainSecuritySettings();
    const [step, setStep] = useState<'new' | 'confirm'>();
    const [pin, setPin] = useState('');
    const [isConfirming, setIsConfirming] = useState(false);

    const keychain = sdk.keychain;
    if (
        !passwordResetWithBiometry ||
        !keychain?.confirmPasswordResetWithBiometry ||
        !keychain.resetPasswordWithBiometry
    ) {
        return null;
    }

    const start = async () => {
        setIsConfirming(true);
        try {
            await keychain.confirmPasswordResetWithBiometry!();
            setStep('new');
        } catch (e) {
            toastError(e);
        } finally {
            setIsConfirming(false);
        }
    };

    const confirm = async (value: string) => {
        if (value !== pin) {
            return false;
        }
        try {
            await keychain.resetPasswordWithBiometry!(value);
            onReset();
            return true;
        } catch (e) {
            // The biometry check is used up by any attempt; a new one starts over.
            toastError(e);
            setStep(undefined);
            setPin('');
            return false;
        }
    };

    if (step === undefined) {
        return (
            <div className="absolute inset-x-4 top-[calc(5rem+env(safe-area-inset-top))] z-[2] flex justify-center">
                <Button variant="tertiary" size="small" loading={isConfirming} onClick={start}>
                    {t('forgot_pin_use_biometry')}
                </Button>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-10 bg-backgroundPage pb-[env(safe-area-inset-bottom)]">
            {step === 'new' ? (
                <MobileProPin
                    key="new"
                    title={t('create_pin_new_title')}
                    onBack={() => setStep(undefined)}
                    onSubmit={value => {
                        setPin(value);
                        setStep('confirm');
                    }}
                />
            ) : (
                <MobileProPin
                    key="confirm"
                    title={t('create_pin_repeat_title')}
                    onBack={() => {
                        setPin('');
                        setStep('new');
                    }}
                    onSubmit={confirm}
                />
            )}
        </div>
    );
};
