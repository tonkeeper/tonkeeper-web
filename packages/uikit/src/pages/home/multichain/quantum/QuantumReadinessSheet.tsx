import { FC, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import BigNumber from 'bignumber.js';
import { fromNano } from '@ton/core';
import { BRAND_CONFIG } from '@tonkeeper/core/dist/config/brand';
import { isUserCancellation } from '@tonkeeper/core/dist/errors/UserCancelledError';
import { RESERVE_KEYS_AMOUNT } from '@tonkeeper/core/dist/service/quantumReadinessService';
import { quantumBackupOutcome } from '@tonkeeper/core/dist/service/quantumReadinessSummary';
import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';

import { WalletEmoji } from '../../../../components/shared/emoji/WalletEmoji';
import { useAppSdk } from '../../../../hooks/appSdk';
import { useTranslation } from '../../../../hooks/translation';
import { useToast } from '../../../../hooks/useNotification';
import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';
import IcExclamationmarkCircle32 from '../../../../icons/components/IcExclamationmarkCircle32';
import { Button, Loader } from '../../../../primitives';
import {
    Modal,
    ModalFooter,
    ModalFooterPortal,
    useSetModalOnBack,
    useSetModalTopBarTitle
} from '../../../../primitives/Modal';
import {
    QuantumWallet,
    ReserveKeysFailure,
    ReserveKeysSendError,
    useBackUpReserveKeys,
    useQuantumWallets
} from '../../../../state/quantumReadiness';
import { MultichainDetailCell } from '../MultichainDetailCell';
import { QuantumWalletsList } from './QuantumWalletsList';
import { StepTransition } from './StepTransition';
import posterIdle from './assets/quantum-poster-idle.png';
import posterPending from './assets/quantum-poster-pending.png';
import posterSuccess from './assets/quantum-poster-success.png';

type Step = 'promo' | 'status' | 'confirm' | 'signing' | 'done' | 'partial';

/** How long a failure line stays in place of the confirm button. */
const FAILURE_SHOWN_MS = 3_000;

const FAILURE_KEY: Record<ReserveKeysFailure, string> = {
    battery: 'quantum_readiness_error_battery',
    failed: 'quantum_readiness_error_failed'
};

const idsOf = (wallets: QuantumWallet[]) => wallets.map(({ account }) => account.id);

const inState = (wallets: QuantumWallet[], state: QuantumWallet['state']) =>
    wallets.filter(wallet => wallet.state === state);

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
    <div className="flex animate-step-in flex-col items-center gap-1 px-6 pb-4 text-center">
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

/** The wallets with their checks, under a title in the top bar, and one button for the checked ones. */
const WalletsStep: FC<{
    title: string;
    wallets: QuantumWallet[];
    checked: string[];
    onChange: (checked: string[]) => void;
    action: string;
    onAction: () => void;
    onBack?: () => void;
}> = ({ title, wallets, checked, onChange, action, onAction, onBack }) => {
    useSetModalTopBarTitle(title);
    useSetModalOnBack(onBack);
    return (
        <>
            <div className="animate-step-in pb-4">
                <QuantumWalletsList wallets={wallets} checked={checked} onChange={onChange} />
            </div>
            <ModalFooterPortal>
                <ModalFooter className="animate-step-in">
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        disabled={checked.length === 0}
                        onClick={onAction}
                    >
                        {action}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </>
    );
};

/** Which wallets the backup is for; opens the choice when there is one. */
const WalletsCell: FC<{ selected: QuantumWallet[]; isAll: boolean; onChoose?: () => void }> = ({
    selected,
    isAll,
    onChoose
}) => {
    const { t } = useTranslation();
    const single = selected.length === 1 ? selected[0].account : undefined;

    const cell = (
        <MultichainDetailCell
            label={t('send_confirm_wallet')}
            value={
                <span className="inline-flex max-w-full items-center justify-end gap-1.5">
                    {single && (
                        <WalletEmoji emoji={single.emoji} emojiSize="16px" containerSize="16px" />
                    )}
                    <span className="truncate">
                        {single
                            ? single.name
                            : isAll
                            ? t('quantum_readiness_confirm_all_wallets')
                            : t('domain_move_wallet_count', { count: selected.length })}
                    </span>
                    {onChoose && <IcChevronRight16 className="size-4 shrink-0 text-iconTertiary" />}
                </span>
            }
        />
    );

    if (!onChoose) return cell;
    return (
        <button
            type="button"
            onClick={onChoose}
            className="block w-full cursor-pointer text-left transition-colors duration-100 hover:bg-backgroundContentTint"
        >
            {cell}
        </button>
    );
};

const QuantumReadinessFlow: FC<{ onClose: () => void; startsWithPromo: boolean }> = ({
    onClose,
    startsWithPromo
}) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const toast = useToast();
    const wallets = useQuantumWallets() ?? [];
    const backUp = useBackUpReserveKeys();

    const notReady = inState(wallets, 'not-ready');
    const [step, setStep] = useState<Step>(() => {
        if (inState(wallets, 'preparing').length > 0) return 'signing';
        if (startsWithPromo || inState(wallets, 'ready').length === 0) return 'promo';
        return 'status';
    });
    const [selectedIds, setSelectedIds] = useState(() => idsOf(notReady));
    /** The wallets the last confirmation was for: how it ended is told about them only. */
    const [runIds, setRunIds] = useState(() => idsOf(inState(wallets, 'preparing')));
    /** The checks of the open list; they count once the user is done with it. */
    const [draftIds, setDraftIds] = useState<string[] | undefined>();
    const [failure, setFailure] = useState<ReserveKeysFailure | undefined>();
    const runFailure = useRef<ReserveKeysFailure | undefined>();

    // The next posters are ready by the time their step comes.
    useEffect(() => {
        [posterPending, posterSuccess].forEach(src => {
            new Image().src = src;
        });
    }, []);

    const isMounted = useRef(true);
    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
        };
    }, []);

    const run = wallets.filter(({ account }) => runIds.includes(account.id));
    const runReady = inState(run, 'ready');
    const runLeft = inState(run, 'not-ready');
    const outcome = quantumBackupOutcome(
        runIds.map(id => run.find(({ account }) => account.id === id)?.state ?? 'unknown')
    );
    const isRunning = run.some(wallet => wallet.state === 'preparing');

    useEffect(() => {
        if (step === 'confirm' && isRunning) setStep('signing');
    }, [step, isRunning]);

    useEffect(() => {
        if (step !== 'signing' || backUp.isLoading || outcome === 'pending') return;
        if (outcome === 'failed') {
            setStep('confirm');
            setFailure(runFailure.current ?? 'failed');
            sdk.hapticNotification('error');
        } else {
            setStep(outcome);
            sdk.hapticNotification('success');
        }
    }, [step, outcome, backUp.isLoading, sdk]);

    useEffect(() => {
        if (!failure) return undefined;
        const handle = window.setTimeout(() => setFailure(undefined), FAILURE_SHOWN_MS);
        return () => window.clearTimeout(handle);
    }, [failure]);

    const closeChoice = useCallback(() => setDraftIds(undefined), []);

    const confirm = (ids: string[]) => {
        setSelectedIds(ids);
        setStep('confirm');
    };

    const isOffline = () => {
        if (navigator.onLine) return false;
        toast(t('multichain_swap_offline'));
        return true;
    };

    const selected = notReady.filter(({ account }) => selectedIds.includes(account.id));

    const onConfirm = async () => {
        if (isOffline()) return;
        setFailure(undefined);
        runFailure.current = undefined;
        setRunIds(idsOf(selected));
        try {
            runFailure.current = await backUp.mutateAsync(selected);
            setStep('signing');
        } catch (e) {
            if (isUserCancellation(e)) return;
            const reason = e instanceof ReserveKeysSendError ? e.reason : 'failed';
            if (!isMounted.current) {
                toast(t(FAILURE_KEY[reason]));
                return;
            }
            sdk.hapticNotification('error');
            setStep('confirm');
            setFailure(reason);
        }
    };

    if (step === 'status') {
        const checked = idsOf(selected);
        return (
            <StepTransition step="status">
                <WalletsStep
                    key="status"
                    title={t('quantum_readiness_settings_title')}
                    wallets={wallets}
                    checked={checked}
                    onChange={setSelectedIds}
                    action={t('quantum_readiness_status_back_up', { count: checked.length })}
                    onAction={() => confirm(checked)}
                />
            </StepTransition>
        );
    }

    if (step === 'confirm' && draftIds) {
        return (
            <StepTransition step="choose">
                <WalletsStep
                    key="choose"
                    title={t('quantum_readiness_choose_title')}
                    wallets={notReady}
                    checked={draftIds}
                    onChange={setDraftIds}
                    action={t('send_done')}
                    onAction={() => {
                        setSelectedIds(draftIds);
                        closeChoice();
                    }}
                    onBack={closeChoice}
                />
            </StepTransition>
        );
    }

    if (step === 'promo') {
        return (
            <StepTransition step="promo">
                <Poster src={posterIdle} />
                <Heading
                    key="promo"
                    title={t('quantum_readiness_promo_title')}
                    description={t('quantum_readiness_promo_description')}
                />
                <ModalFooterPortal>
                    <ModalFooter key="promo" className="animate-step-in gap-4">
                        <Button
                            variant="primaryBlue"
                            size="large"
                            fullWidth
                            onClick={() => !isOffline() && confirm(idsOf(notReady))}
                        >
                            {t('quantum_readiness_promo_action')}
                        </Button>
                        <Button variant="secondary" size="large" fullWidth onClick={onClose}>
                            {t('later')}
                        </Button>
                        <p className="px-4 text-center text-body2 text-textSecondary">
                            {t('quantum_readiness_promo_fee')}
                        </p>
                    </ModalFooter>
                </ModalFooterPortal>
            </StepTransition>
        );
    }

    if (step === 'confirm') {
        const isSeveral = selected.length > 1;
        const amount = formatAmount(
            new BigNumber(fromNano(RESERVE_KEYS_AMOUNT)).multipliedBy(selected.length),
            { unit: BRAND_CONFIG.coinSymbol }
        );
        const canChoose = notReady.length > 1 && !backUp.isLoading;
        return (
            <StepTransition step={failure ? 'confirm-failure' : 'confirm'}>
                <Poster src={posterIdle} />
                <Heading key="confirm" title={t('quantum_readiness_confirm_title')} />
                <div className="animate-step-in pt-1.5">
                    <div className="overflow-hidden rounded-medium bg-backgroundContent">
                        <WalletsCell
                            selected={selected}
                            isAll={selected.length === notReady.length}
                            onChoose={canChoose ? () => setDraftIds(idsOf(selected)) : undefined}
                        />
                        <MultichainDetailCell
                            label={t('send_confirm_network')}
                            value={BRAND_CONFIG.chainName}
                        />
                        <MultichainDetailCell
                            label={t('send_amount')}
                            value={amount}
                            sub={t(
                                isSeveral
                                    ? 'quantum_readiness_confirm_amount_hint_several'
                                    : 'quantum_readiness_confirm_amount_hint'
                            )}
                        />
                        <MultichainDetailCell
                            label={t('send_network_fee')}
                            value={t('quantum_readiness_confirm_fee_free')}
                            sub={t('quantum_readiness_confirm_fee_hint')}
                            last
                        />
                    </div>
                    <p className="px-1 pb-4 pt-3 text-body2 text-textSecondary">
                        {t(
                            isSeveral
                                ? 'quantum_readiness_confirm_note_several'
                                : 'quantum_readiness_confirm_note'
                        )}
                    </p>
                </div>
                <ModalFooterPortal>
                    <ModalFooter key="confirm" className="animate-step-in">
                        {failure ? (
                            <FailureLine text={t(FAILURE_KEY[failure])} />
                        ) : (
                            <Button
                                variant="primaryBlue"
                                size="large"
                                fullWidth
                                disabled={selected.length === 0}
                                loading={backUp.isLoading}
                                onClick={onConfirm}
                            >
                                {t('confirm')}
                            </Button>
                        )}
                    </ModalFooter>
                </ModalFooterPortal>
            </StepTransition>
        );
    }

    if (step === 'signing') {
        return (
            <StepTransition step="signing">
                <Poster src={posterPending} />
                <Heading
                    key="signing"
                    title={t('quantum_readiness_signing_title')}
                    description={
                        runIds.length > 1
                            ? t('quantum_readiness_signing_description_several', {
                                  count: runIds.length
                              })
                            : t('quantum_readiness_signing_description')
                    }
                />
                <ModalFooterPortal>
                    <ModalFooter key="signing" className="animate-step-in">
                        <div className="flex h-[88px] items-center justify-center">
                            <Loader size="medium" />
                        </div>
                    </ModalFooter>
                </ModalFooterPortal>
            </StepTransition>
        );
    }

    if (step === 'partial') {
        return (
            <StepTransition step="partial">
                <Poster src={posterIdle} />
                <Heading
                    key="partial"
                    title={t('quantum_readiness_partial_title', {
                        ready: runReady.length,
                        total: run.length
                    })}
                    description={
                        runLeft.length === 1
                            ? t('quantum_readiness_partial_description', {
                                  name: runLeft[0].account.name
                              })
                            : t('quantum_readiness_partial_description_several', {
                                  count: runLeft.length
                              })
                    }
                />
                <ModalFooterPortal>
                    <ModalFooter key="partial" className="animate-step-in gap-4">
                        <Button
                            variant="primaryBlue"
                            size="large"
                            fullWidth
                            onClick={() => confirm(idsOf(runLeft))}
                        >
                            {t('new_networks_try_again')}
                        </Button>
                        <Button variant="secondary" size="large" fullWidth onClick={onClose}>
                            {t('later')}
                        </Button>
                    </ModalFooter>
                </ModalFooterPortal>
            </StepTransition>
        );
    }

    return (
        <StepTransition step="done">
            <Poster src={posterSuccess} />
            <Heading
                key="done"
                title={
                    runIds.length > 1
                        ? t('quantum_readiness_done_title_several', { count: runIds.length })
                        : t('quantum_readiness_done_title')
                }
                description={t(
                    runIds.length > 1
                        ? 'quantum_readiness_done_description_several'
                        : 'quantum_readiness_done_description'
                )}
            />
            <ModalFooterPortal>
                <ModalFooter key="done" className="animate-step-in">
                    <Button variant="primaryBlue" size="large" fullWidth onClick={onClose}>
                        {t('send_done')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </StepTransition>
    );
};

/**
 * The TEP-911 backup of all the wallets in one sheet: the promo, or the
 * status of each wallet once some are ready, then confirm, backing up and how
 * it ended. Closing it while the keys are backing up does not stop the
 * backup; the status follows it, and reopening the sheet lands on it.
 */
export const QuantumReadinessSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    /** Opens on the promo even when some wallets are ready. */
    startsWithPromo?: boolean;
}> = ({ isOpen, onClose, startsWithPromo = false }) => (
    <Modal isOpen={isOpen} onClose={onClose} variant="alert">
        <QuantumReadinessFlow onClose={onClose} startsWithPromo={startsWithPromo} />
    </Modal>
);
