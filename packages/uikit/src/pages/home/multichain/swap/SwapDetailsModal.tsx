import { FC } from 'react';
import {
    MultichainActivity,
    MultichainActivityAsset,
    swapExplorerLinks
} from '@tonkeeper/core/dist/service/multichainActivityService';

import { useAppSdk } from '../../../../hooks/appSdk';
import { useTranslation } from '../../../../hooks/translation';
import { Button, Loader, useSkeletonMask } from '../../../../primitives';
import { Modal } from '../../../../primitives/Modal';
import IcArrowDown16 from '../../../../icons/components/IcArrowDown16';
import IcGlobe16 from '../../../../icons/components/IcGlobe16';
import {
    displayTokenSymbol,
    formatHistoryAmount,
    formatHistoryDateTime
} from '../history/multichain-history-utils';
import {
    fiat,
    LabelValueCell,
    TokenCircle,
    useActivityTokenImage
} from '../history/MultichainHistoryDetailParts';

const SwapLeg: FC<{
    label: string;
    token: MultichainActivityAsset | undefined;
    amount: string | undefined;
    chain: string;
    image: string | undefined;
}> = ({ label, token, amount, chain, image }) => {
    // The destination leg of a pending cross-chain swap has no amount until it settles.
    const mask = useSkeletonMask(amount === undefined);
    return (
        <div className="flex min-h-[78px] items-center gap-3 rounded-medium bg-backgroundContent px-4 [--tk-skeleton-fill:var(--tk-background-content-tint)]">
            <TokenCircle src={image} chain={chain} className="size-11 shrink-0" />
            <div className="min-w-0">
                <div className="text-body2 text-textSecondary">{label}</div>
                <div {...mask({ w: 120 })} className="truncate text-num3 text-textPrimary">
                    {formatHistoryAmount(amount ?? '0', token?.decimals ?? 0)}{' '}
                    {token ? displayTokenSymbol(token) : ''}
                </div>
            </div>
        </div>
    );
};

/** What a sent swap paid and received, and where it stands: pending, done or failed. */
export const SwapDetailsModal: FC<{
    activity?: MultichainActivity;
    isOpen: boolean;
    onClose: () => void;
}> = ({ activity, isOpen, onClose }) => {
    const {
        t,
        i18n: { language }
    } = useTranslation();
    const sdk = useAppSdk();
    const outImage = useActivityTokenImage(activity?.outToken);
    const inImage = useActivityTokenImage(activity?.inToken);
    const feePending = useSkeletonMask(true);

    if (!activity) return null;

    const pending = activity.status === 'pending';
    const failed = activity.status === 'failed' || activity.status === 'dropped';
    const { sent, received } = swapExplorerLinks(activity);
    const receiving = pending && !received;
    const batteryFee = activity.batteryCharges;
    const feeKnown = batteryFee !== undefined || Boolean(activity.feeToken && activity.feeAmount);

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            topBarTitle={t('multichain_swap_details_title')}
            mobileHeight="auto"
        >
            <div className="flex flex-col">
                <div className="relative flex flex-col gap-2">
                    <SwapLeg
                        label={t('multichain_swap_you_send')}
                        token={activity.outToken}
                        amount={activity.outAmount ?? '0'}
                        chain={activity.fromChain}
                        image={outImage}
                    />
                    <SwapLeg
                        label={t('multichain_swap_you_receive')}
                        token={activity.inToken}
                        amount={
                            pending && !activity.inAmount ? undefined : activity.inAmount ?? '0'
                        }
                        chain={activity.toChain}
                        image={inImage}
                    />
                    <span className="absolute right-4 top-[calc(50%-20px)] flex size-10 items-center justify-center rounded-full border-2 border-backgroundPage bg-buttonTertiaryBackground text-buttonTertiaryForeground">
                        <IcArrowDown16 className="size-4" />
                    </span>
                </div>

                <div className="mt-2 overflow-hidden rounded-medium [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                    <LabelValueCell
                        label={t('battery_history_date')}
                        value={formatHistoryDateTime(language, activity.blockTimeMs)}
                    />
                    {(feeKnown || pending) && (
                        <LabelValueCell
                            label={t('send_network_fee')}
                            value={
                                batteryFee !== undefined ? (
                                    t('send_fee_charges', { count: batteryFee })
                                ) : feeKnown ? (
                                    `${formatHistoryAmount(
                                        activity.feeAmount as string,
                                        activity.feeToken?.decimals ?? 0
                                    )} ${
                                        activity.feeToken
                                            ? displayTokenSymbol(activity.feeToken)
                                            : ''
                                    }`
                                ) : (
                                    <span {...feePending({ w: 90 })} className="inline-block">
                                        0
                                    </span>
                                )
                            }
                            sub={
                                feeKnown && batteryFee === undefined
                                    ? fiat(activity.feeAmountUsd)
                                    : undefined
                            }
                        />
                    )}
                    <LabelValueCell
                        label={t('status')}
                        value={
                            pending ? (
                                <span className="inline-flex items-center gap-1.5 text-textSecondary">
                                    {t('multichain_history_pending')}
                                    <Loader size="small" className="text-iconSecondary" />
                                </span>
                            ) : failed ? (
                                t('multichain_history_failed')
                            ) : (
                                t('send_done')
                            )
                        }
                        valueClassName={failed ? 'text-accentRed' : undefined}
                        last
                    />
                </div>

                {(sent || received || receiving) && (
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-2 py-2">
                        {sent && (
                            <Button
                                variant="secondary"
                                size="small"
                                leftIcon={<IcGlobe16 />}
                                onClick={() => sdk.openPage(sent.url)}
                            >
                                {t('transaction_type_sent')} {sent.shortHash}
                            </Button>
                        )}
                        {received && (
                            <Button
                                variant="secondary"
                                size="small"
                                leftIcon={<IcGlobe16 />}
                                onClick={() => sdk.openPage(received.url)}
                            >
                                {t('transaction_type_receive')} {received.shortHash}
                            </Button>
                        )}
                        {receiving && (
                            <span className="flex h-9 items-center gap-2 rounded-full bg-buttonSecondaryBackground px-4 text-label2 text-textSecondary">
                                <Loader size="small" className="text-iconSecondary" />
                                {t('multichain_history_receiving')}
                            </span>
                        )}
                    </div>
                )}
            </div>
        </Modal>
    );
};
