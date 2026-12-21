import { Action, JettonVerificationType } from '@tonkeeper/core/dist/tonApiV2';
import { FEE_ACTION_NAME } from '@tonkeeper/core/dist/service/ton-blockchain/sender/gasless-message-sender';
import { formatAddress } from '@tonkeeper/core/dist/utils/common';
import { toScaledUIWeiAmount } from '@tonkeeper/core/dist/entries/crypto/asset/scaled-ui';
import React, { FC } from 'react';
import { useFormatCoinValue } from '../../../hooks/balance';
import { useTranslation } from '../../../hooks/translation';
import { FailedNote, ReceiveActivityAction, SendActivityAction } from '../ActivityActionLayout';
import { ActivityIcon, ReceiveIcon, SentIcon, SwapIcon } from '../ActivityIcons';
import {
    AmountText,
    ColumnLayout,
    Description,
    ErrorAction,
    FirstLabel,
    FirstLine,
    ListItemGrid,
    SecondLine,
    SecondaryText,
    toAddressTextValue
} from '../CommonAction';
import { toDexName } from '../NotificationCommon';
import { useSwapValue } from './JettonNotifications';
import { useActiveTonNetwork, useActiveWallet } from '../../../state/wallet';
import { sanitizeJetton } from '../../../libs/common';

export interface JettonActionProps {
    action: Action;
    date: string;
}

export const JettonTransferAction: FC<{ action: Action; date: string }> = ({ action, date }) => {
    const wallet = useActiveWallet();
    const network = useActiveTonNetwork();
    const { jettonTransfer } = action;

    const format = useFormatCoinValue();
    const { t } = useTranslation();

    if (!jettonTransfer) {
        return <ErrorAction />;
    }

    const isScam = jettonTransfer.jetton.verification === 'blacklist';
    const amount = format(
        toScaledUIWeiAmount(jettonTransfer.amount, jettonTransfer.jetton.scaledUi),
        jettonTransfer.jetton.decimals
    );

    if (jettonTransfer.sender?.address === wallet.rawAddress) {
        return (
            <SendActivityAction
                amount={amount}
                symbol={sanitizeJetton(
                    jettonTransfer.jetton.symbol,
                    jettonTransfer.jetton.verification === JettonVerificationType.Blacklist
                )}
                recipient={toAddressTextValue(
                    jettonTransfer.recipient?.name,
                    formatAddress(
                        jettonTransfer.recipient?.address ?? jettonTransfer.recipientsWallet,
                        network
                    )
                )}
                isScam={isScam}
                date={date}
                comment={jettonTransfer.comment}
                status={action.status}
                title={
                    action.simplePreview?.name === FEE_ACTION_NAME
                        ? t('transaction_fee')
                        : undefined
                }
            />
        );
    }

    return (
        <ReceiveActivityAction
            amount={amount}
            symbol={sanitizeJetton(
                jettonTransfer.jetton.symbol,
                jettonTransfer.jetton.verification === JettonVerificationType.Blacklist
            )}
            sender={toAddressTextValue(
                jettonTransfer.sender?.name,
                formatAddress(
                    jettonTransfer.sender?.address ?? jettonTransfer.sendersWallet,
                    network
                )
            )}
            isScam={jettonTransfer.sender?.isScam || isScam}
            date={date}
            comment={jettonTransfer.comment}
            status={action.status}
        />
    );
};

export const JettonSwapAction: FC<JettonActionProps> = ({ action, date }) => {
    const { t } = useTranslation();
    const { jettonSwap } = action;

    const [valueIn, valueOut] = useSwapValue(jettonSwap);

    if (!jettonSwap) {
        return <ErrorAction />;
    }

    return (
        <ListItemGrid>
            <ActivityIcon status={action.status}>
                <SwapIcon />
            </ActivityIcon>
            <Description>
                <FirstLine>
                    <FirstLabel>{t('swap_title')}</FirstLabel>
                    <AmountText green></AmountText>
                    <AmountText green>
                        +&thinsp;
                        {valueOut}
                    </AmountText>
                </FirstLine>
                <FirstLine>
                    <SecondaryText>{toDexName(jettonSwap.dex)}</SecondaryText>
                    <AmountText></AmountText>
                    <AmountText>-&thinsp;{valueIn}</AmountText>
                </FirstLine>
                <SecondLine>
                    <SecondaryText></SecondaryText>
                    <SecondaryText>{date}</SecondaryText>
                </SecondLine>
            </Description>
            <FailedNote status={action.status} />
        </ListItemGrid>
    );
};

export const JettonBurnAction: FC<JettonActionProps> = ({ action, date }) => {
    const { t } = useTranslation();
    const { jettonBurn } = action;
    const format = useFormatCoinValue();
    const network = useActiveTonNetwork();

    if (!jettonBurn) {
        return <ErrorAction />;
    }
    return (
        <ListItemGrid>
            <ActivityIcon status={action.status}>
                <SentIcon />
            </ActivityIcon>
            <ColumnLayout
                title={t('transactions_burned')}
                amount={
                    <>
                        -&thinsp;
                        {format(
                            toScaledUIWeiAmount(jettonBurn.amount, jettonBurn.jetton.scaledUi),
                            jettonBurn.jetton.decimals
                        )}
                    </>
                }
                entry={jettonBurn.jetton.symbol}
                address={formatAddress(jettonBurn.jetton.address, network, true)}
                date={date}
            />
            <FailedNote status={action.status} />
        </ListItemGrid>
    );
};

export const JettonMintAction: FC<JettonActionProps> = ({ action, date }) => {
    const { t } = useTranslation();
    const { jettonMint } = action;
    const format = useFormatCoinValue();
    const network = useActiveTonNetwork();

    if (!jettonMint) {
        return <ErrorAction />;
    }

    const isScam = jettonMint.jetton.verification === 'blacklist';

    return (
        <ListItemGrid>
            <ActivityIcon status={action.status}>
                <ReceiveIcon />
            </ActivityIcon>
            <ColumnLayout
                title={t('transaction_type_mint')}
                amount={
                    <>
                        +&thinsp;
                        {format(
                            toScaledUIWeiAmount(jettonMint.amount, jettonMint.jetton.scaledUi),
                            jettonMint.jetton.decimals
                        )}
                    </>
                }
                entry={sanitizeJetton(
                    jettonMint.jetton.symbol,
                    jettonMint.jetton.verification === JettonVerificationType.Blacklist
                )}
                address={formatAddress(jettonMint.jetton.address, network, true)}
                date={date}
                green={!isScam}
                isScam={isScam}
            />
            <FailedNote status={action.status} />
        </ListItemGrid>
    );
};
