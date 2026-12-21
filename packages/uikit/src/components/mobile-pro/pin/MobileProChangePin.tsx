import { FC, useMemo, useRef, useState } from 'react';
import { CSSTransition, TransitionGroup } from 'react-transition-group';
import { childFactoryCreator, duration } from '../../transfer/common';
import { MobileProPin } from './MobileProPin';
import { SlideAnimation } from '../../shared/SlideAnimation';
import { useTranslation } from '../../../hooks/translation';
import { Notification, useSetNotificationOnBack } from '../../Notification';
import { useAppSdk } from '../../../hooks/appSdk';
import { useToastMutationError } from '../../../hooks/useNotification';

export const MobileProChangePin: FC<{ onComplete: () => void }> = ({ onComplete }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const toastError = useToastMutationError();

    const [oldPin, setOldPin] = useState<string>();
    const oldPinChecked = oldPin !== undefined;

    const [pin, setPin] = useState('');

    const oldPinRef = useRef<HTMLDivElement>(null);
    const setPinRef = useRef<HTMLDivElement>(null);
    const confirmPinRef = useRef<HTMLDivElement>(null);
    const [right, setRight] = useState(true);
    const [newPinChecked, setNewPinChecked] = useState(false);

    const checkNewPin = (val: string) => {
        if (val !== pin) {
            return Promise.resolve(false);
        }

        setTimeout(async () => {
            try {
                // A check allows the change for a short time only, and typing
                // the new PIN twice can take longer than that.
                if (!(await sdk.keychain!.checkPassword(oldPin!))) {
                    throw new Error('The current PIN is no longer accepted');
                }
                await sdk.keychain!.updatePassword(pin);
            } catch (e) {
                toastError(e);
            } finally {
                onComplete();
            }
        }, 400);
        setNewPinChecked(true);
        setRight(true);
        return Promise.resolve(true);
    };

    const onBack = useMemo(() => {
        if (!oldPinChecked || !pin || newPinChecked) {
            return undefined;
        }

        return () => {
            setRight(false);
            setPin('');
        };
    }, [oldPinChecked, pin, newPinChecked]);

    useSetNotificationOnBack(onBack);

    const view = !oldPinChecked ? 'old_pin' : pin ? 'confirm_pin' : 'set_pin';
    const nodeRef =
        view === 'set_pin' ? setPinRef : view === 'confirm_pin' ? confirmPinRef : oldPinRef;
    return (
        <SlideAnimation className="h-full">
            <TransitionGroup childFactory={childFactoryCreator(right)} style={{ height: '100%' }}>
                <CSSTransition
                    key={view}
                    nodeRef={nodeRef}
                    classNames="right-to-left"
                    addEndListener={done => {
                        setTimeout(done, duration);
                    }}
                >
                    <div ref={nodeRef} style={{ height: '100%' }}>
                        {view === 'old_pin' && (
                            <MobileProPin
                                title={t('create_pin_current_title')}
                                onSubmit={async v => {
                                    setRight(true);
                                    const isCorrect = await sdk.keychain!.checkPassword(v);
                                    if (isCorrect) {
                                        setOldPin(v);
                                    }
                                    return isCorrect;
                                }}
                            />
                        )}
                        {view === 'set_pin' && (
                            <MobileProPin
                                title={t('create_pin_new_title')}
                                onSubmit={v => {
                                    setRight(true);
                                    setPin(v);
                                }}
                            />
                        )}
                        {view === 'confirm_pin' && (
                            <MobileProPin
                                title={t('create_pin_repeat_title')}
                                onSubmit={checkNewPin}
                            />
                        )}
                    </div>
                </CSSTransition>
            </TransitionGroup>
        </SlideAnimation>
    );
};

export const MobileProChangePinNotification: FC<{ isOpen: boolean; onClose: () => void }> = ({
    isOpen,
    onClose
}) => {
    return (
        <Notification isOpen={isOpen} handleClose={onClose} mobileFullScreen>
            {() => <MobileProChangePin onComplete={onClose} />}
        </Notification>
    );
};
