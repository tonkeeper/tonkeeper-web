import { FC, ReactNode, useEffect, useState } from 'react';
import BigNumber from 'bignumber.js';
import { fromNano } from '@ton/core';
import { BRAND_CONFIG } from '@tonkeeper/core/dist/config/brand';
import { UserCancelledError } from '@tonkeeper/core/dist/errors/UserCancelledError';
import { RESERVE_KEYS_AMOUNT } from '@tonkeeper/core/dist/service/quantumReadinessService';
import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';

import { useAppSdk } from '../../../../hooks/appSdk';
import { useTranslation } from '../../../../hooks/translation';
import { useToast } from '../../../../hooks/useNotification';
import IcExclamationmarkCircle32 from '../../../../icons/components/IcExclamationmarkCircle32';
import { Button, Loader } from '../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';
import {
    ReserveKeysFailure,
    ReserveKeysSendError,
    useBackUpReserveKeys,
    useQuantumReadinessStatus
} from '../../../../state/quantumReadiness';
import { useActiveAccount } from '../../../../state/wallet';
import { MultichainDetailCell } from '../MultichainDetailCell';
import { NftActionWalletCell } from '../collectibles/MultichainNftActionConfirm';
import posterIdle from './assets/quantum-poster-idle.png';
import posterPending from './assets/quantum-poster-pending.png';
import posterSuccess from './assets/quantum-poster-success.png';

type Step = 'promo' | 'confirm' | 'signing' | 'done';

/** How long a failure line stays in place of the confirm button. */
const FAILURE_SHOWN_MS = 3_000;

const isUserCancel = (e: unknown) =>
    e instanceof UserCancelledError || (e as Error | undefined)?.message === 'Cancel auth request';

/**
 * Starts at the top edge of the card, under the floating close button: the
 * negative margins undo the body's padding and its reserved top bar height.
 * Wider than 378px, object-cover would cut the top of the glow.
 */
const Poster: FC<{ src: string }> = ({ src }) => (
    <div className="-mx-4 -mt-16 flex justify-center">
        <img
            src={src}
            alt=""
            className="pointer-events-none h-[202px] w-[378px] max-w-full object-cover [mask-image:linear-gradient(to_bottom,#000_79%,transparent_107%)]"
        />
    </div>
);

const Heading: FC<{ title: ReactNode; description?: ReactNode }> = ({ title, description }) => (
    <div className="flex flex-col items-center gap-1 px-6 pb-4 text-center">
        <p className="text-balance text-h2 text-textPrimary">{title}</p>
        {description && <p className="text-balance text-body1 text-textSecondary">{description}</p>}
    </div>
);

const FailureLine: FC<{ text: string }> = ({ text }) => (
    <div className="flex h-[88px] flex-col items-center justify-center gap-1">
        <IcExclamationmarkCircle32 className="size-8 text-accentRed" />
        <p className="w-full truncate text-center text-label2 text-accentRed">{text}</p>
    </div>
);

/**
 * The TEP-911 backup flow in one sheet: promo, confirm, backing up, done.
 * Closing it while the keys are backing up does not stop the backup; the
 * status follows it, and reopening the sheet lands on the same step.
 */
export const QuantumReadinessSheet: FC<{ isOpen: boolean; onClose: () => void }> = ({
    isOpen,
    onClose
}) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const toast = useToast();
    const account = useActiveAccount();
    const status = useQuantumReadinessStatus();
    const backUp = useBackUpReserveKeys();

    const [step, setStep] = useState<Step>('promo');
    const [failure, setFailure] = useState<ReserveKeysFailure | undefined>();

    useEffect(() => {
        if (!isOpen) return;
        if (status === 'preparing') setStep('signing');
        else if (status === 'ready') setStep(current => (current === 'signing' ? 'done' : current));
    }, [isOpen, status]);

    useEffect(() => {
        if (step !== 'signing') return;
        if (status === 'ready') {
            setStep('done');
            sdk.hapticNotification('success');
        } else if (status === 'not-ready' && !backUp.isLoading) {
            setStep('confirm');
            setFailure('failed');
            sdk.hapticNotification('error');
        }
    }, [step, status, backUp.isLoading, sdk]);

    useEffect(() => {
        if (!failure) return undefined;
        const handle = window.setTimeout(() => setFailure(undefined), FAILURE_SHOWN_MS);
        return () => window.clearTimeout(handle);
    }, [failure]);

    const onBackUp = () => {
        if (!navigator.onLine) {
            toast(t('chart_no_internet'));
            return;
        }
        setStep('confirm');
    };

    const onConfirm = async () => {
        setFailure(undefined);
        try {
            const result = await backUp.mutateAsync();
            setStep(result === 'already-ready' ? 'done' : 'signing');
        } catch (e) {
            if (isUserCancel(e)) return;
            sdk.hapticNotification('error');
            setFailure(e instanceof ReserveKeysSendError ? e.reason : 'failed');
        }
    };

    const afterClose = () => {
        setFailure(undefined);
        setStep(status === 'preparing' ? 'signing' : 'promo');
    };

    const amount = formatAmount(new BigNumber(fromNano(RESERVE_KEYS_AMOUNT)), {
        unit: BRAND_CONFIG.coinSymbol
    });

    return (
        <Modal isOpen={isOpen} onClose={onClose} afterClose={afterClose} variant="alert">
            {step === 'promo' && (
                <>
                    <Poster src={posterIdle} />
                    <Heading
                        title={t('quantum_readiness_promo_title')}
                        description={t('quantum_readiness_promo_description')}
                    />
                    <ModalFooterPortal>
                        <ModalFooter>
                            <Button variant="primaryBlue" size="large" fullWidth onClick={onBackUp}>
                                {t('quantum_readiness_promo_action')}
                            </Button>
                            <Button variant="secondary" size="large" fullWidth onClick={onClose}>
                                {t('later')}
                            </Button>
                            <p className="px-4 pt-2 text-center text-body2 text-textSecondary">
                                {t('quantum_readiness_promo_fee')}
                            </p>
                        </ModalFooter>
                    </ModalFooterPortal>
                </>
            )}

            {step === 'confirm' && (
                <>
                    <Poster src={posterIdle} />
                    <Heading title={t('quantum_readiness_confirm_title')} />
                    <div className="pt-1.5">
                        <div className="overflow-hidden rounded-medium bg-backgroundContent">
                            <NftActionWalletCell emoji={account.emoji} name={account.name} />
                            <MultichainDetailCell
                                label={t('send_confirm_network')}
                                value={BRAND_CONFIG.chainName}
                            />
                            <MultichainDetailCell
                                label={t('send_amount')}
                                value={amount}
                                sub={t('quantum_readiness_confirm_amount_hint')}
                            />
                            <MultichainDetailCell
                                label={t('send_network_fee')}
                                value={t('quantum_readiness_confirm_fee_free')}
                                sub={t('quantum_readiness_confirm_fee_hint')}
                                last
                            />
                        </div>
                        <p className="px-1 pb-4 pt-3 text-body2 text-textSecondary">
                            {t('quantum_readiness_confirm_note')}
                        </p>
                    </div>
                    <ModalFooterPortal>
                        <ModalFooter>
                            {failure ? (
                                <FailureLine
                                    text={t(
                                        failure === 'battery'
                                            ? 'quantum_readiness_error_battery'
                                            : 'quantum_readiness_error_failed'
                                    )}
                                />
                            ) : (
                                <Button
                                    variant="primaryBlue"
                                    size="large"
                                    fullWidth
                                    loading={backUp.isLoading}
                                    onClick={onConfirm}
                                >
                                    {t('confirm')}
                                </Button>
                            )}
                        </ModalFooter>
                    </ModalFooterPortal>
                </>
            )}

            {step === 'signing' && (
                <>
                    <Poster src={posterPending} />
                    <Heading
                        title={t('quantum_readiness_signing_title')}
                        description={t('quantum_readiness_signing_description')}
                    />
                    <ModalFooterPortal>
                        <ModalFooter>
                            <div className="flex h-[88px] items-center justify-center">
                                <Loader size="medium" />
                            </div>
                        </ModalFooter>
                    </ModalFooterPortal>
                </>
            )}

            {step === 'done' && (
                <>
                    <Poster src={posterSuccess} />
                    <Heading
                        title={t('quantum_readiness_done_title')}
                        description={t('quantum_readiness_done_description')}
                    />
                    <ModalFooterPortal>
                        <ModalFooter>
                            <Button variant="primaryBlue" size="large" fullWidth onClick={onClose}>
                                {t('send_done')}
                            </Button>
                        </ModalFooter>
                    </ModalFooterPortal>
                </>
            )}
        </Modal>
    );
};
