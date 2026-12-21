import { MobileProPin } from '../components/mobile-pro/pin/MobileProPin';
import { FC, useRef, useState } from 'react';
import { useCanPromptTouchId } from '../state/password';
import { childFactoryCreator, duration } from '../components/transfer/common';
import { TransitionGroup, CSSTransition } from 'react-transition-group';
import styled, { useTheme } from 'styled-components';
import { Body2, H3 } from '../components/Text';
import { Button } from '../components/fields/Button';
import { SlideAnimation } from '../components/shared/SlideAnimation';
import { useTranslation } from '../hooks/translation';
import { useAppSdk } from '../hooks/appSdk';

export const MobileProCreatePasswordPage = () => {
    const sdk = useAppSdk();
    const { t } = useTranslation();
    const [pin, setPin] = useState('');
    const [pinSaved, setPinSaved] = useState(false);

    const { data: canPromptBiometrics } = useCanPromptTouchId();

    const setPinRef = useRef<HTMLDivElement>(null);
    const confirmPinRef = useRef<HTMLDivElement>(null);
    const biometricsRef = useRef<HTMLDivElement>(null);
    const freeProRef = useRef<HTMLDivElement>(null);
    const [right, setRight] = useState(true);
    const [pinChecked, setPinChecked] = useState(false);

    const finish = async () => sdk.keychain!.updatePassword(pin);

    const checkPin = (val: string) => {
        if (val !== pin) {
            return Promise.resolve(false);
        }

        setTimeout(() => {
            setPinSaved(true);
            if (!canPromptBiometrics) {
                finish();
            }
        }, 400);
        setPinChecked(true);
        setRight(true);
        return Promise.resolve(true);
    };

    const onBack = () => {
        if (pinChecked) {
            return;
        }
        setRight(false);
        setPin('');
    };

    let view;

    switch (true) {
        case pinSaved && canPromptBiometrics:
            view = 'biometrics';
            break;
        case !!pin:
            view = 'confirm_pin';
            break;
        default:
            view = 'set_pin';
            break;
    }

    const nodeRef = {
        set_pin: setPinRef,
        confirm_pin: confirmPinRef,
        biometrics: biometricsRef,
        free_pro: freeProRef
    }[view];

    return (
        <Wrapper>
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
                        {view === 'set_pin' && (
                            <MobileProPin
                                title={t('create_pin_title')}
                                onSubmit={v => {
                                    setRight(true);
                                    setPin(v);
                                }}
                            />
                        )}
                        {view === 'confirm_pin' && (
                            <MobileProPin
                                title={t('create_pin_repeat_title')}
                                onSubmit={checkPin}
                                onBack={onBack}
                            />
                        )}
                        {view === 'biometrics' && (
                            <EnableBiometryPage
                                onSubmit={v => sdk.keychain!.setBiometry(v).finally(finish)}
                            />
                        )}
                    </div>
                </CSSTransition>
            </TransitionGroup>
        </Wrapper>
    );
};

const FullScreenWrapper = styled.div`
    height: 100%;
    display: flex;
    flex-direction: column;
    position: relative;
    padding: 0 32px;
`;

const Wrapper = styled(SlideAnimation)`
    padding-bottom: env(safe-area-inset-bottom);
    padding-top: env(safe-area-inset-top);
    box-sizing: border-box;
    height: 100%;
`;

const BiometricsFirstBlockWrapper = styled.div`
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding-bottom: 16px;
    max-width: 326px;
    text-align: center;
    margin: 0 auto;
    text-wrap: balance;

    > svg {
        margin: 0 -32px 16px;
    }

    > ${Body2} {
        color: ${p => p.theme.textSecondary};
    }
`;

const LaterButton = styled(Button)`
    position: absolute;
    top: 8px;
    right: 16px;
`;

const SecondBlockWrapper = styled.div`
    padding: 16px 0 32px;
    width: 100%;
`;

const EnableBiometryPage: FC<{ onSubmit: (val: boolean) => void }> = ({ onSubmit }) => {
    const { t } = useTranslation();
    const theme = useTheme();
    return (
        <FullScreenWrapper>
            <LaterButton secondary onClick={() => onSubmit(false)}>
                {t('later')}
            </LaterButton>
            <BiometricsFirstBlockWrapper>
                <svg
                    width="326"
                    height="180"
                    viewBox="0 0 326 180"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                >
                    <path
                        d="M34 116C34 104.766 34.0016 96.4607 34.5383 89.8909C35.0732 83.3445 36.1295 78.6977 38.1418 74.7484C41.7849 67.5982 47.5982 61.7849 54.7484 58.1418C58.6977 56.1295 63.3445 55.0732 69.8909 54.5383C76.4607 54.0016 84.7659 54 96 54H230C241.234 54 249.539 54.0016 256.109 54.5383C262.655 55.0732 267.302 56.1295 271.252 58.1418C278.402 61.7849 284.215 67.5982 287.858 74.7484C289.871 78.6977 290.927 83.3445 291.462 89.8909C291.998 96.4607 292 104.766 292 116V146H34V116Z"
                        stroke={theme.iconTertiary}
                        strokeWidth="4"
                    />
                    <rect y="68" width="326" height="76" fill="url(#paint0_linear_56970_570233)" />
                    <rect y="144" width="326" height="4" fill="black" />
                    <rect
                        x="97.5"
                        y="0.5"
                        width="131"
                        height="131"
                        rx="31.5"
                        fill={theme.backgroundContent}
                    />
                    <rect
                        x="97.5"
                        y="0.5"
                        width="131"
                        height="131"
                        rx="31.5"
                        stroke={theme.iconTertiary}
                    />
                    <path
                        d="M127.513 57.3052C129.293 57.9644 130.809 57.0415 131.436 55.4595C136.577 41.8804 148.541 33.2451 162.878 33.2451C168.613 33.2451 172.832 34.3328 176.919 36.1785C178.864 37.0684 180.544 37.0684 181.303 35.3875C181.929 34.0691 181.467 32.6519 179.819 31.6631C174.414 28.532 169.338 27.5762 162.878 27.5762C145.608 27.5762 132.128 37.0354 125.964 52.8557C125.206 54.8003 125.898 56.7449 127.513 57.3052ZM132.358 88.5833C133.347 89.9346 135.259 90.1653 136.577 89.0447C139.181 86.8694 140.631 83.2769 140.631 79.2229C140.631 74.345 138.555 71.8071 138.555 66.27C138.555 52.8887 149.497 41.9463 162.878 41.9463C178.534 41.9463 188.949 54.9321 188.949 74.5427C188.949 82.5847 187.598 87.8252 186.477 90.4949C185.851 91.9121 186.378 93.593 187.763 94.2522C189.213 95.0103 191.124 94.3181 191.685 92.7361C192.937 89.4731 194.618 83.4087 194.618 74.5098C194.618 51.6033 181.896 36.3103 162.878 36.3103C146.399 36.3103 132.886 49.7905 132.886 66.27C132.886 71.9719 135.061 75.7952 135.094 79.1899C135.094 81.4641 134.204 83.3428 132.919 84.6611C131.765 85.8806 131.502 87.3967 132.358 88.5833ZM199.99 70.9172C201.638 70.9172 202.759 69.5659 202.627 67.885C201.408 53.4819 196.694 45.1763 188.685 37.4639C187.466 36.2773 185.62 36.4751 184.631 37.6946C183.544 38.8481 183.774 40.4961 185.027 41.7156C192.179 48.9006 196.134 56.7449 197.156 68.0828C197.354 69.7637 198.474 70.9172 199.99 70.9172ZM149.168 74.345C148.278 72.0708 147.322 69.5989 147.322 66.27C147.322 57.7007 154.309 50.6804 162.878 50.6804C166.076 50.6804 167.031 50.9771 169.635 52.0977C171.118 52.7568 172.535 52.3284 173.129 51.1089C173.887 49.6917 173.491 47.9778 171.876 47.0879C169.47 45.6707 166.636 45.0115 162.878 45.0115C151.211 45.0115 141.62 54.6355 141.62 66.27C141.62 70.0933 142.675 73.9165 143.597 76.4873C144.224 78.1682 145.938 78.8274 147.618 78.1682C149.102 77.6079 149.695 75.9929 149.168 74.345ZM175.897 57.47C178.765 62.2161 180.314 68.1487 180.314 76.2236C180.314 84.8589 178.007 93.0986 174.315 97.5481C173.326 98.8005 173.392 100.481 174.447 101.47C175.7 102.624 177.677 102.459 178.666 101.141C183.148 95.1421 185.917 85.6499 185.917 76.0918C185.917 64.688 183.511 59.4475 180.775 54.4707C179.918 52.9546 178.138 52.4272 176.754 53.1523C175.172 53.9434 174.941 55.9209 175.897 57.47ZM149.102 99.8552C154.968 95.1421 158.297 87.5286 158.264 79.157C158.231 72.7959 156.023 69.0056 156.023 65.8745C156.023 61.9524 158.759 59.4146 162.878 59.4146C168.383 59.4146 171.118 65.1494 171.448 75.96C171.81 85.8477 168.416 95.241 163.043 99.8552C161.857 100.844 161.593 102.426 162.384 103.678C163.373 105.063 165.35 105.326 166.603 104.107C172.601 98.7017 176.82 86.9683 176.787 75.5974C176.721 61.5239 172.107 53.7786 162.878 53.7786C155.66 53.7786 150.453 58.6235 150.453 65.4131C150.453 69.5989 152.529 74.4438 152.595 79.157C152.628 85.8806 150.123 91.7803 145.608 95.4387C144.356 96.4934 144.092 98.0425 144.949 99.3608C145.971 100.811 147.816 100.943 149.102 99.8552ZM129.293 78.7944C130.711 78.333 131.436 76.8499 131.106 75.2349C130.216 71.6423 129.788 68.9397 129.854 64.3584C129.854 62.8423 128.865 61.6228 127.415 61.3921C125.734 61.1614 124.284 62.249 124.152 64.1606C123.921 68.2146 124.316 71.9719 125.668 76.7839C126.129 78.4319 127.744 79.2888 129.293 78.7944ZM167.064 82.6836C167.855 77.6409 167.559 72.0378 165.878 66.6326C165.35 64.9187 163.867 64.0947 162.318 64.5891C160.802 65.0176 160.011 66.5007 160.472 68.0828C161.923 73.1584 162.153 77.3772 161.494 81.8267C161.263 83.4087 162.055 84.8589 163.702 85.1226C165.317 85.3862 166.801 84.3645 167.064 82.6836ZM141.686 95.2739C144.652 93.7908 147.849 89.4072 148.937 86.0454C149.431 84.5293 148.607 82.9143 147.19 82.4199C145.74 81.9255 144.257 82.7825 143.663 84.3645C142.741 86.8694 141.356 88.7151 139.115 90.3301C137.698 91.3848 137.138 92.769 137.698 94.1533C138.357 95.6365 140.071 96.1309 141.686 95.2739ZM157.407 102.657C160.143 100.613 162.747 96.9219 164.395 92.8679C165.054 91.187 164.362 89.5061 162.911 89.0447C161.198 88.4185 159.846 89.3083 159.121 90.9563C157.869 93.7908 156.32 96.0649 153.947 98.0754C152.727 99.0972 152.43 100.745 153.254 102.031C154.078 103.316 155.99 103.646 157.407 102.657Z"
                        fill={theme.iconPrimary}
                    />
                    <defs>
                        <linearGradient
                            id="paint0_linear_56970_570233"
                            x1="163"
                            y1="68"
                            x2="163"
                            y2="144"
                            gradientUnits="userSpaceOnUse"
                        >
                            <stop stopOpacity="0" />
                            <stop offset="0.0666667" stopOpacity="0.01" />
                            <stop offset="0.133333" stopOpacity="0.03551" />
                            <stop offset="0.2" stopOpacity="0.0816599" />
                            <stop offset="0.266667" stopOpacity="0.147411" />
                            <stop offset="0.333333" stopOpacity="0.231775" />
                            <stop offset="0.4" stopOpacity="0.331884" />
                            <stop offset="0.466667" stopOpacity="0.442691" />
                            <stop offset="0.533333" stopOpacity="0.557309" />
                            <stop offset="0.6" stopOpacity="0.668116" />
                            <stop offset="0.666667" stopOpacity="0.768225" />
                            <stop offset="0.733333" stopOpacity="0.852589" />
                            <stop offset="0.8" stopOpacity="0.91834" />
                            <stop offset="0.866667" stopOpacity="0.96449" />
                            <stop offset="0.933333" stopOpacity="0.991353" />
                            <stop offset="1" />
                        </linearGradient>
                    </defs>
                </svg>

                <H3>{t('pro_set_up_boimetry_title')}</H3>
                <Body2>{t('pro_set_up_boimetry_subtitle')}</Body2>
            </BiometricsFirstBlockWrapper>
            <SecondBlockWrapper>
                <Button primary fullWidth size="large" onClick={() => onSubmit(true)}>
                    {t('continue')}
                </Button>
            </SecondBlockWrapper>
        </FullScreenWrapper>
    );
};
