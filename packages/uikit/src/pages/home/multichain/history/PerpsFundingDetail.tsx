import { FC } from 'react';

import {
    explorerLinkForActivity,
    MultichainActivity,
    transactionIdForActivity
} from '@tonkeeper/core/dist/service/multichainActivityService';
import { isPerpsDollar, perpsMetaOf } from '@tonkeeper/core/dist/service/multichainPerpsActivity';

import { WalletEmoji } from '../../../../components/shared/emoji/WalletEmoji';
import { useAppSdk } from '../../../../hooks/appSdk';
import { useTranslation } from '../../../../hooks/translation';
import IcTrayArrowDown28 from '../../../../icons/components/IcTrayArrowDown28';
import IcTrayArrowUp28 from '../../../../icons/components/IcTrayArrowUp28';
import { Loader } from '../../../../primitives';
import { TokenImage } from '../TokenImage';
import {
    assetChainCode,
    chainBadgeLabel,
    displayTokenSymbol,
    formatHistoryAmount,
    formatHistoryDateTime,
    protocolDisplayName
} from './multichain-history-utils';
import {
    AmountTitle,
    ChainBadge,
    ExplorerButton,
    fiat,
    LabelValueCell,
    showsChainBadge,
    TokenCircle,
    useActivityTokenImage
} from './MultichainHistoryDetailParts';
import { PerpsFundingLeg, perpsFundingFiat, perpsFundingLegs } from './perps-history-detail-utils';

const LegImage: FC<{ leg: PerpsFundingLeg; kind: 'deposit' | 'withdrawal'; className: string }> = ({
    leg,
    kind,
    className
}) => {
    const image = useActivityTokenImage(leg.token);
    if (!leg.isPerpsBalance) {
        return <TokenCircle src={image} chain={assetChainCode(leg.token)} className={className} />;
    }
    const Icon = kind === 'deposit' ? IcTrayArrowDown28 : IcTrayArrowUp28;
    return (
        <TokenImage
            src={image}
            fallback={
                <span className="flex size-full items-center justify-center rounded-full bg-backgroundContent text-iconSecondary">
                    <Icon className="size-7" />
                </span>
            }
            className={className}
        />
    );
};

/** The chain badge after a wallet leg; the balance leg reads in plain USDC. */
const legNetwork = (leg: PerpsFundingLeg): string | undefined => {
    const chain = leg.isPerpsBalance ? '' : assetChainCode(leg.token);
    return chain ? chainBadgeLabel(chain) : undefined;
};

/**
 * A deposit to or a withdrawal from the perps balance: the balance leg in
 * USDC and, when the backend sends it, the wallet's token on the other side.
 * A failed one names what happened to the money.
 */
export const PerpsFundingDetail: FC<{
    activity: MultichainActivity;
    kind: 'deposit' | 'withdrawal';
    walletName: string;
    walletEmoji?: string;
}> = ({ activity, kind, walletName, walletEmoji }) => {
    const {
        t,
        i18n: { language }
    } = useTranslation();
    const sdk = useAppSdk();
    const legs = perpsFundingLegs(activity, kind);
    const isFailed = activity.status === 'failed' || activity.status === 'dropped';
    const isPending = activity.status === 'pending';
    const date = formatHistoryDateTime(language, activity.blockTimeMs);
    const txId = transactionIdForActivity(activity);
    const explorer = explorerLinkForActivity(activity);
    const protocol =
        activity.protocol?.trim().toLowerCase() === 'lighter'
            ? 'Lighter'
            : protocolDisplayName(activity);
    const feeVisible = Boolean(activity.feeToken && activity.feeAmount);
    const refunded = perpsMetaOf(activity).withdrawalOutcome === 'refunded';

    const dateLine =
        activity.status === 'confirmed'
            ? t(
                  kind === 'deposit'
                      ? 'multichain_history_perps_deposited_on'
                      : 'multichain_history_perps_withdrawn_on',
                  { date }
              )
            : `${t(
                  kind === 'deposit'
                      ? 'multichain_history_perps_deposit'
                      : 'multichain_history_perps_withdrawal'
              )} · ${date}`;

    return (
        <div className="flex flex-col items-center">
            {legs.length === 2 ? (
                <div className="relative h-[72px] w-[136px]">
                    <LegImage
                        leg={legs[0]}
                        kind={kind}
                        className="absolute left-0 top-0 size-[72px] bg-backgroundContent"
                    />
                    <LegImage
                        leg={legs[1]}
                        kind={kind}
                        className="absolute left-16 top-0 size-[72px] border-4 border-backgroundPage bg-backgroundContent"
                    />
                </div>
            ) : (
                legs[0] && (
                    <div className="relative size-24">
                        <LegImage leg={legs[0]} kind={kind} className="size-24" />
                        {!legs[0].isPerpsBalance && showsChainBadge(legs[0].token) && (
                            <ChainBadge
                                chain={assetChainCode(legs[0].token)}
                                className="-bottom-1 -right-1 size-8"
                            />
                        )}
                    </div>
                )
            )}

            <div className="mt-5 flex flex-col items-center gap-1 px-8 text-center">
                <h2 className="text-h2 text-textPrimary">
                    {legs.map(leg => (
                        <div key={leg.token.assetId + leg.raw}>
                            <AmountTitle
                                sign={leg.positive ? '+' : '−'}
                                amount={formatHistoryAmount(leg.raw, leg.token.decimals)}
                                symbol={displayTokenSymbol(leg.token)}
                                network={legNetwork(leg)}
                            />
                        </div>
                    ))}
                </h2>
                {perpsFundingFiat(legs[legs.length - 1]) && (
                    <div className="text-body1 text-textSecondary">
                        {perpsFundingFiat(legs[legs.length - 1])}
                    </div>
                )}
                <div className="text-body1 text-textSecondary">{dateLine}</div>
                {isPending && (
                    <div className="flex items-center gap-1.5 text-body1 text-textSecondary">
                        {t('multichain_history_pending')}
                        <Loader size="small" className="text-iconSecondary" />
                    </div>
                )}
            </div>

            <div className="mt-2 w-full px-4">
                <div className="overflow-hidden rounded-medium">
                    <LabelValueCell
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
                    <LabelValueCell
                        label={t(
                            kind === 'deposit'
                                ? 'multichain_history_perps_deposited_to'
                                : 'multichain_history_perps_withdrawn_from'
                        )}
                        value={t('perps_balance')}
                        last={!protocol && !feeVisible && !txId && !isFailed}
                    />
                    {protocol && (
                        <LabelValueCell
                            label={t('multichain_history_protocol')}
                            value={protocol}
                            last={!feeVisible && !txId && !isFailed}
                        />
                    )}
                    {feeVisible && activity.feeToken && activity.feeAmount && (
                        <LabelValueCell
                            label={t('send_network_fee')}
                            value={`${formatHistoryAmount(
                                activity.feeAmount,
                                activity.feeToken.decimals
                            )} ${displayTokenSymbol(activity.feeToken)}`}
                            sub={
                                isPerpsDollar(activity.feeToken)
                                    ? undefined
                                    : fiat(activity.feeAmountUsd)
                            }
                            last={!txId && !isFailed}
                        />
                    )}
                    {txId && (
                        <LabelValueCell
                            label={t('multichain_history_perps_transaction_hash')}
                            value={
                                <button
                                    type="button"
                                    onClick={() => sdk.copyToClipboard(txId.hash, t('copied'))}
                                    className="text-label1 text-textPrimary"
                                >
                                    {txId.shortHash}
                                </button>
                            }
                            last={!isFailed}
                        />
                    )}
                    {isFailed && (
                        <LabelValueCell
                            label={t('status')}
                            value={t(
                                refunded
                                    ? 'perps_deposit_status_refunded'
                                    : 'multichain_history_failed'
                            )}
                            valueClassName="text-accentOrange"
                            last
                        />
                    )}
                </div>
            </div>

            {explorer && <ExplorerButton explorer={explorer} />}
        </div>
    );
};
