import { TonConnectTransactionPayload } from '@tonkeeper/core/dist/entries/tonConnect';
import React, { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled, { css } from 'styled-components';
import { useAppSdk } from '../../hooks/appSdk';
import { useTranslation } from '../../hooks/translation';
import { CheckmarkCircleIcon, ErrorIcon, ExclamationMarkCircleIcon } from '../Icon';
import {
    Notification,
    NotificationBlock,
    NotificationFooter,
    NotificationFooterPortal,
    NotificationHeader,
    NotificationHeaderPortal,
    NotificationTitleRow
} from '../Notification';
import { SkeletonListWithImages } from '../Skeleton';
import { H2, Label2 } from '../Text';
import { Button } from '../fields/Button';
import { MainButton, ResultButton, TransferViewHeaderBlock } from '../transfer/common';
import { EmulationList } from './EstimationLayout';
import { useAccountsState, useActiveAccountQuery } from '../../state/wallet';
import { AccountAndWalletInfo } from '../account/AccountAndWalletInfo';
import { useIsActiveAccountMultisig } from '../../state/multisig';
import { MultisigOrderLifetimeMinutes } from '../../libs/multisig';
import { MultisigOrderFormView } from '../transfer/MultisigOrderFormView';
import {
    BATTERY_SENDER_CHOICE,
    EXTERNAL_SENDER_CHOICE,
    SenderChoice,
    TonSenderChoiceUserAvailable,
    useTonConnectAvailableSendersChoices
} from '../../hooks/blockchain/useSender';
import {
    useTonConnectTransactionEstimation,
    useTonConnectTransactionSendMutation
} from '../../state/tonConnectTransaction';
import { TonConnectTransactionSheet } from '../../pages/home/multichain/connect/TonConnectTransactionSheet';
import { ActionFeeDetailsUniversal, SelectSenderDropdown } from '../activity/NotificationCommon';
import { MultisigOrderError } from '@tonkeeper/core/dist/service/ton-blockchain/encoder/multisig-encoder';
import { multisigViolationKey } from '../multisig/multisigViolationKey';
import { NotEnoughBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBalanceError';
import { BLOCKCHAIN_NAME } from '@tonkeeper/core/dist/entries/crypto';
import { getErrorText } from '@tonkeeper/core/dist/errors/TranslatableError';
import { isUserCancellation } from '@tonkeeper/core/dist/errors/UserCancelledError';
import { isBroadcastOutcomeUnknown } from '@tonkeeper/core/dist/utils/broadcastOutcome';
import { WalletId } from '@tonkeeper/core/dist/entries/wallet';
import { useTonConnectConfirmOperation } from '../../hooks/analytics/ton-connect';

const ButtonGap = styled.div`
    ${props =>
        props.theme.displayType === 'full-width'
            ? css`
                  height: 1rem;
              `
            : css`
                  display: none;
              `}
`;

const ButtonRowStyled = styled.div`
    display: flex;
    gap: 1rem;
    width: 100%;

    & > * {
        flex: 1;
    }
`;

const NotificationSkeleton: FC<{
    handleClose: (result?: { boc: string; senderChoice: SenderChoice }) => void;
}> = ({ handleClose }) => {
    const { t } = useTranslation();

    return (
        <NotificationBlock>
            <SkeletonListWithImages size={3} margin fullWidth />
            <ButtonGap />
            <NotificationFooterPortal>
                <NotificationFooter>
                    <ButtonRowStyled>
                        <Button size="large" type="button" onClick={() => handleClose()}>
                            {t('notifications_alert_cancel')}
                        </Button>
                        <Button size="large" type="submit" primary loading>
                            {t('confirm')}
                        </Button>
                    </ButtonRowStyled>
                </NotificationFooter>
            </NotificationFooterPortal>
        </NotificationBlock>
    );
};

const ErrorStyled = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    margin: 1rem 0 2rem;
`;

const Header = styled(H2)`
    text-align: center;
`;

const ExclamationMarkCircleIconStyled = styled(ExclamationMarkCircleIcon)`
    min-width: 32px;
    min-height: 32px;
`;

const ResultButtonErrored = styled(ResultButton)`
    height: fit-content;
`;

const ActionFeeDetailsUniversalStyled = styled(ActionFeeDetailsUniversal)`
    background-color: transparent;
    width: 100%;
    margin-top: -24px;

    > * {
        border-top: none !important;
    }
`;

const TonTransactionContent: FC<{
    params: TonConnectTransactionPayload;
    handleClose: (result?: { boc: string; senderChoice: SenderChoice }) => void;
    waitInvalidation?: boolean;
    multisigTTL?: MultisigOrderLifetimeMinutes;
    walletId?: WalletId;
    onSendStateChange?: (state: DappSendState) => void;
    isSending?: () => boolean;
}> = ({
    params,
    handleClose,
    waitInvalidation,
    multisigTTL,
    walletId,
    onSendStateChange,
    isSending
}) => {
    const sdk = useAppSdk();

    const { t } = useTranslation();

    const { data: availableSendersChoices, isLoading: isChoicesLoading } =
        useTonConnectAvailableSendersChoices(params);
    const [selectedSenderType, onSenderTypeChange] = useState<TonSenderChoiceUserAvailable['type']>(
        EXTERNAL_SENDER_CHOICE.type
    );
    const availableSendersChoicesKey = useMemo(
        () => availableSendersChoices?.map(c => c.type).join('|') ?? '',
        [availableSendersChoices]
    );
    useEffect(() => {
        const first = availableSendersChoices?.[0];
        if (first && first.type !== selectedSenderType) {
            onSenderTypeChange(first.type);
        }

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [availableSendersChoicesKey]);

    const senderChoice: SenderChoice = useMemo(() => {
        if (selectedSenderType === BATTERY_SENDER_CHOICE.type) {
            return BATTERY_SENDER_CHOICE;
        }

        if (selectedSenderType === EXTERNAL_SENDER_CHOICE.type) {
            return EXTERNAL_SENDER_CHOICE;
        }

        if (selectedSenderType === 'gasless') {
            return (
                availableSendersChoices?.find(s => s.type === 'gasless') || EXTERNAL_SENDER_CHOICE
            );
        }

        throw new Error('Unexpected sender choice');
    }, [selectedSenderType, availableSendersChoices]);

    const {
        data: estimate,
        isLoading: isEstimating,
        isError,
        error
    } = useTonConnectTransactionEstimation(params, senderChoice, {
        multisigTTL,
        paramsLoading: isChoicesLoading
    });
    const {
        mutateAsync,
        isLoading,
        error: sendError,
        data: sendResult
    } = useTonConnectTransactionSendMutation(params, estimate, {
        multisigTTL,
        waitInvalidation,
        senderChoice,
        walletId
    });
    const confirmOperation = useTonConnectConfirmOperation('sendTransaction');

    const onSubmit = async () => {
        if (isSending?.()) return;
        confirmOperation.start();
        onSendStateChange?.('sending');
        try {
            const result = await mutateAsync();
            confirmOperation.succeed();
            sdk.hapticNotification('success');
            setTimeout(() => handleClose({ boc: result, senderChoice }), 300);
        } catch (e) {
            confirmOperation.fail(e);
            sdk.hapticNotification('error');
            onSendStateChange?.(isUserCancellation(e) ? 'idle' : 'failed');
            if (isBroadcastOutcomeUnknown(e)) sdk.topMessage(t('send_may_have_been_sent'));
            setTimeout(() => handleClose(), 3000);
            console.error(e);
        }
    };

    if (isEstimating) {
        return <NotificationSkeleton handleClose={handleClose} />;
    }

    const done = sendResult !== undefined;

    return (
        <NotificationBlock>
            {error && error instanceof NotEnoughBalanceError ? (
                <>
                    <ErrorStyled>
                        <ErrorIcon />
                        <Header>{t('send_screen_steps_amount_insufficient_balance')}</Header>
                    </ErrorStyled>
                    <SelectSenderDropdown
                        blockchain={BLOCKCHAIN_NAME.TON}
                        availableSendersOptions={availableSendersChoices}
                        onSenderTypeChange={onSenderTypeChange}
                        selectedSenderType={selectedSenderType}
                    />
                </>
            ) : error instanceof MultisigOrderError ? (
                <div className="w-full rounded-medium bg-backgroundContent px-3 py-2 text-body2 text-accentRed">
                    {t(multisigViolationKey(error.violation))}
                </div>
            ) : (
                <EmulationList isError={isError} event={estimate?.event} hideExtraDetails />
            )}
            {!!estimate?.fee && (
                <ActionFeeDetailsUniversalStyled
                    blockchain={BLOCKCHAIN_NAME.TON}
                    availableSendersOptions={availableSendersChoices}
                    selectedSenderType={selectedSenderType}
                    onSenderTypeChange={onSenderTypeChange}
                    fee={estimate.fee}
                />
            )}
            <ButtonGap />
            <NotificationFooterPortal>
                <NotificationFooter>
                    {sendError ? (
                        <ResultButtonErrored>
                            <ExclamationMarkCircleIconStyled />
                            <Label2>{getErrorText(sendError, { t })}</Label2>
                        </ResultButtonErrored>
                    ) : done ? (
                        <ResultButton done>
                            <CheckmarkCircleIcon />
                            <Label2>{t('ton_login_success')}</Label2>
                        </ResultButton>
                    ) : (
                        <ButtonRowStyled>
                            <Button
                                size="large"
                                type="button"
                                loading={isLoading}
                                disabled={isLoading}
                                onClick={() => handleClose()}
                            >
                                {t('notifications_alert_cancel')}
                            </Button>
                            <Button
                                size="large"
                                type="button"
                                primary
                                loading={isLoading}
                                disabled={isLoading || isError}
                                onClick={onSubmit}
                            >
                                {t('confirm')}
                            </Button>
                        </ButtonRowStyled>
                    )}
                </NotificationFooter>
            </NotificationFooterPortal>
        </NotificationBlock>
    );
};

const NotificationTitleRowStyled = styled(NotificationTitleRow)`
    align-items: flex-start;
`;

const NotificationTitleWithWalletName: FC<{ onClose: () => void }> = ({ onClose }) => {
    const { t } = useTranslation();

    return (
        <NotificationHeaderPortal>
            <NotificationHeader>
                <NotificationTitleRowStyled handleClose={onClose}>
                    <div>
                        {t('txActions_signRaw_title')}
                        <AccountAndWalletInfo />
                    </div>
                </NotificationTitleRowStyled>
            </NotificationHeader>
        </NotificationHeaderPortal>
    );
};

/**
 * `sending`: confirmed and not answered yet. `failed`: confirmed, but the send
 * failed, so the transaction may still be on chain.
 */
export type DappSendState = 'idle' | 'sending' | 'failed';

export interface TonTransactionNotificationProps {
    params: TonConnectTransactionPayload | null;
    handleClose: (
        result?: { boc: string; senderChoice: SenderChoice },
        /** Without a result: the send was tried and failed, rather than the user declining. */
        failure?: { sendFailed: boolean }
    ) => void;
    waitInvalidation?: boolean;
    walletId?: WalletId;
    /** Page or manifest URL of the requesting dApp. */
    dappUrl?: string;
    onSendStateChange?: (state: DappSendState) => void;
    /** A send of this request is running, also when another sheet started it. */
    isSending?: () => boolean;
}

/**
 * The send state lives here, above both sheets: a change of the active account
 * swaps the sheet, and the request on screen still has a payment behind it.
 */
export const TonTransactionNotification: FC<TonTransactionNotificationProps> = ({
    handleClose,
    onSendStateChange,
    ...props
}) => {
    const sdk = useAppSdk();
    const { data: activeAccount } = useActiveAccountQuery();
    const { params } = props;

    const sendState = useRef<DappSendState>('idle');
    useEffect(() => {
        sendState.current = 'idle';
    }, [params]);
    const isSending = useCallback(() => sendState.current === 'sending', []);

    const sheetProps = {
        ...props,
        isSending,
        onSendStateChange: (state: DappSendState) => {
            sendState.current = state;
            onSendStateChange?.(state);
        },
        handleClose: (result?: { boc: string; senderChoice: SenderChoice }) => {
            if (result) {
                handleClose(result);
            } else if (isSending()) {
                // Nothing is sent yet while the Signer app has the message.
                sdk.uiEvents.emit('signerTxCancel');
            } else {
                handleClose(undefined, { sendFailed: sendState.current === 'failed' });
            }
        }
    };

    if (activeAccount?.type === 'multichain') {
        return <TonConnectTransactionSheet {...sheetProps} />;
    }
    return <LegacyTonTransactionNotification {...sheetProps} />;
};

const LegacyTonTransactionNotification: FC<TonTransactionNotificationProps> = ({
    params,
    handleClose,
    waitInvalidation,
    walletId,
    onSendStateChange,
    isSending
}) => {
    const { t } = useTranslation();
    // This modal is mounted eagerly by ModalsRoot, so it can render before the
    // accounts query resolves; `useAccountsState()` returns undefined until then.
    const wallets = useAccountsState() ?? [];
    const isActiveAccountMultisig = useIsActiveAccountMultisig();
    const [multisigTTL, setMultisigTTL] = useState<MultisigOrderLifetimeMinutes | undefined>();

    const onClose = useCallback(
        (result?: { boc: string; senderChoice: SenderChoice }) => {
            // The form holds the parameters of a running send, so it stays as it is.
            if (result || !isSending?.()) {
                setTimeout(() => setMultisigTTL(undefined), 400);
            }
            handleClose(result);
        },
        [setMultisigTTL, handleClose, isSending]
    );

    const Content = useCallback(() => {
        if (!params) return undefined;

        if (isActiveAccountMultisig && !multisigTTL) {
            return (
                <MultisigOrderFormView
                    onSubmit={form => setMultisigTTL(form.lifetime)}
                    MainButton={MainButton}
                    header={
                        <TransferViewHeaderBlock
                            title={t('multisig_create_order_title')}
                            onClose={onClose}
                        />
                    }
                    isAnimationProcess={false}
                />
            );
        }

        return (
            <>
                {wallets.length > 1 && (
                    <NotificationTitleWithWalletName onClose={() => onClose()} />
                )}
                <TonTransactionContent
                    params={params}
                    handleClose={boc => (params != null ? onClose(boc) : undefined)}
                    waitInvalidation={waitInvalidation}
                    multisigTTL={multisigTTL}
                    walletId={walletId}
                    onSendStateChange={onSendStateChange}
                    isSending={isSending}
                />
            </>
        );
    }, [
        params,
        onClose,
        wallets.length,
        isActiveAccountMultisig,
        multisigTTL,
        setMultisigTTL,
        t,
        waitInvalidation,
        walletId,
        onSendStateChange,
        isSending
    ]);

    return (
        <>
            <Notification
                isOpen={params != null}
                handleClose={() => onClose()}
                title={wallets.length > 1 ? undefined : t('txActions_signRaw_title')}
                hideButton
                onTopOfBrowser
            >
                {Content}
            </Notification>
        </>
    );
};
