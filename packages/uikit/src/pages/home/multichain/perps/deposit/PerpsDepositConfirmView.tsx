import { FC, ReactNode } from 'react';

import { WalletEmoji } from '../../../../../components/shared/emoji/WalletEmoji';
import { useTranslation } from '../../../../../hooks/translation';
import { Checkbox } from '../../../../../primitives/Checkbox';
import { ModalFooter, ModalFooterPortal } from '../../../../../primitives/Modal';
import { MultichainDetailCell } from '../../MultichainDetailCell';
import { MultichainHint } from '../../MultichainHint';
import { TokenCellIcon } from '../../TokenCell';
import { PerpsPendingValue } from '../PerpsConfirmView';

export interface PerpsDepositConfirmViewProps {
    assetId: string;
    symbol: string;
    image?: string;
    walletName: string;
    walletEmoji: string;
    /** What leaves the wallet, with its ticker. */
    amount: string;
    amountFiat?: string;
    /** What reaches the perps account, in dollars. Unset while the quote loads. */
    toAccount?: string;
    minReceived?: string;
    /** `undefined` while the fee is being priced. */
    fee?: { value: string; sub?: string; hint?: string };
    arrivalMinutes?: number;
    /** The quote is loading: the arrival row holds its place as a skeleton. */
    arrivalPending?: boolean;
    /** Under the arrival time, such as the one-time activation a first deposit includes. */
    arrivalNote?: string;
    error?: string;
    /** The fee cannot be priced before an approval: the warning, and the separate acknowledgement paying needs. */
    feeAcknowledgement?: {
        warning: string;
        label: string;
        checked: boolean;
        onChange: (checked: boolean) => void;
    };
    /** The confirm button, or the settled done row. */
    action: ReactNode;
}

const HintLabel: FC<{ label: string; hint?: string }> = ({ label, hint }) =>
    hint ? (
        <span className="inline-flex items-center gap-1">
            {label}
            <span className="inline-flex whitespace-pre-line">
                <MultichainHint label={label} text={hint} />
            </span>
        </span>
    ) : (
        <>{label}</>
    );

/**
 * The body of the deposit confirmation: the asset, then the wallet, what is
 * sent, what arrives, the fees and the arrival time. Every value is a prop.
 */
export const PerpsDepositConfirmView: FC<PerpsDepositConfirmViewProps> = ({
    assetId,
    symbol,
    image,
    walletName,
    walletEmoji,
    amount,
    amountFiat,
    toAccount,
    minReceived,
    fee,
    arrivalMinutes,
    arrivalPending = false,
    arrivalNote,
    error,
    feeAcknowledgement,
    action
}) => {
    const { t } = useTranslation();
    const pending = <PerpsPendingValue />;

    return (
        <div className="flex min-h-full flex-col">
            <div className="flex flex-col items-center pb-8 pt-2">
                <div className="pb-5">
                    <TokenCellIcon
                        assetId={assetId}
                        image={image}
                        className="size-24 bg-backgroundContentTint"
                    />
                </div>
                <p className="text-body1 text-textSecondary">{t('send_confirm_action')}</p>
                <p className="text-h3 text-textPrimary">
                    {t('perps_deposit')} {symbol}
                </p>
            </div>

            <div className="rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                <MultichainDetailCell
                    label={t('send_confirm_wallet')}
                    value={
                        <span className="inline-flex max-w-full items-center justify-end gap-1.5">
                            <WalletEmoji
                                emoji={walletEmoji}
                                emojiSize="16px"
                                containerSize="16px"
                            />
                            <span className="truncate">{walletName}</span>
                        </span>
                    }
                />
                <MultichainDetailCell
                    label={t('perps_deposit_you_send')}
                    value={amount}
                    sub={amountFiat}
                />
                <MultichainDetailCell
                    label={t('perps_deposit_to_account')}
                    value={toAccount ? `≈ ${toAccount}` : pending}
                />
                <MultichainDetailCell
                    label={t('perps_min_received')}
                    value={minReceived ?? pending}
                />
                <MultichainDetailCell
                    label={<HintLabel label={t('perps_deposit_fees')} hint={fee?.hint} />}
                    value={fee?.value ?? pending}
                    sub={fee?.sub}
                    last={arrivalMinutes === undefined && !arrivalPending}
                />
                {(arrivalMinutes !== undefined || arrivalPending) && (
                    <MultichainDetailCell
                        label={
                            <HintLabel
                                label={t('perps_funding_arrival_time')}
                                hint={t('perps_deposit_arrival_hint')}
                            />
                        }
                        value={
                            arrivalMinutes !== undefined
                                ? t('perps_deposit_up_to_minutes', { minutes: arrivalMinutes })
                                : pending
                        }
                        sub={arrivalNote}
                        last
                    />
                )}
            </div>

            {feeAcknowledgement && (
                <div className="flex flex-col gap-3 px-1 pt-3">
                    <p className="text-body2 text-accentOrange">{feeAcknowledgement.warning}</p>
                    <Checkbox
                        size="s"
                        checked={feeAcknowledgement.checked}
                        onChange={feeAcknowledgement.onChange}
                    >
                        {feeAcknowledgement.label}
                    </Checkbox>
                </div>
            )}

            {error && <p className="px-1 pt-3 text-center text-body2 text-accentRed">{error}</p>}

            <ModalFooterPortal>
                <ModalFooter>{action}</ModalFooter>
            </ModalFooterPortal>
        </div>
    );
};
