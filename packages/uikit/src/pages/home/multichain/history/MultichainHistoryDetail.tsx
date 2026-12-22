import { FC } from 'react';

import {
    explorerLinkForActivity,
    formatMultichainAddress,
    isPerpsActivity,
    MultichainActivity
} from '@tonkeeper/core/dist/service/multichainActivityService';

import { Loader } from '../../../../primitives';
import { Modal } from '../../../../primitives/Modal';
import { useSkeletonMask } from '../../../../primitives';
import { useAppSdk } from '../../../../hooks/appSdk';
import { useTranslation } from '../../../../hooks/translation';
import { networkLabel } from '../multichain-utils';
import {
    activityComment,
    chainBadgeLabel,
    detailAddress,
    displayTokenSymbol,
    formatHistoryAmount,
    formatHistoryDateTime,
    protocolDisplayName,
    tokenStandardLabel
} from './multichain-history-utils';
import {
    AmountTitle,
    Cell,
    ChainBadge,
    ExplorerButton,
    fiat,
    LabelValueCell,
    showsChainBadge,
    TokenCircle,
    useActivityTokenImage
} from './MultichainHistoryDetailParts';
import { NftCollectionLine, nftPreviewUrl, useHistoryNft } from './MultichainHistoryNftCard';
import { PerpsHistoryDetail } from './PerpsHistoryDetail';

interface HistoryDetailProps {
    activity?: MultichainActivity;
    isOpen: boolean;
    onClose: () => void;
}

/** Perps rows open their own sheet; every other activity the chain transfer one. */
export const MultichainHistoryDetail: FC<HistoryDetailProps> = props =>
    props.activity && isPerpsActivity(props.activity) ? (
        <PerpsHistoryDetail {...props} activity={props.activity} />
    ) : (
        <ChainActivityDetail {...props} />
    );

const ChainActivityDetail: FC<HistoryDetailProps> = ({ activity, isOpen, onClose }) => {
    const {
        t,
        i18n: { language }
    } = useTranslation();
    const sdk = useAppSdk();
    const pendingMask = useSkeletonMask(true);

    const isSwap = activity?.activityType === 'swap';
    const isReceive =
        activity?.activityType === 'receive' ||
        activity?.activityType === 'mint' ||
        (activity !== undefined &&
            !['send', 'stake', 'unstake', 'burn', 'swap', 'dns_renew'].includes(
                activity.activityType
            ) &&
            activity.direction === 'in');

    const primaryToken = isReceive ? activity?.inToken : activity?.outToken;
    const nft = useHistoryNft(activity, primaryToken);
    const outImage = useActivityTokenImage(activity?.outToken);
    const inImage = useActivityTokenImage(activity?.inToken);
    const primaryImage = isReceive ? inImage : outImage;

    if (!activity) return null;

    const isFailed = activity.status === 'failed' || activity.status === 'dropped';
    const isPending = activity.status === 'pending';

    const primaryUsd = isReceive ? activity.inAmountUsd : activity.outAmountUsd;

    // A pending cross-chain swap doesn't know its destination leg yet — the
    // backend fills the received amount, fee and destination tx as the swap
    // settles. Those fields mask (they are genuinely in flight); everything
    // already known stays live, per the mockup.
    const pendingInAmount = isSwap && isPending && !activity.inAmount;
    const batteryFee = isReceive ? undefined : activity.batteryCharges;
    const pendingFee =
        isPending && batteryFee === undefined && !(activity.feeToken && activity.feeAmount);

    const dateKey = isSwap
        ? 'multichain_history_swapped_date'
        : activity.activityType === 'stake'
        ? 'multichain_history_staked_date'
        : activity.activityType === 'unstake'
        ? 'multichain_history_unstaked_date'
        : activity.activityType === 'burn'
        ? 'multichain_history_burned_date'
        : activity.activityType === 'dns_renew'
        ? 'multichain_history_renewed_date'
        : isReceive
        ? 'transaction_receive_date'
        : 'transaction_sent_date';

    const counterparty = isReceive ? activity.fromAddress : activity.toAddress;
    // A swap pays out on its destination chain, so the recipient is formatted for that chain.
    const counterpartyChain = isReceive ? activity.fromChain : activity.toChain;
    const counterpartyName = isReceive ? activity.fromName : activity.toName;
    const addressLabel = isReceive
        ? t('multichain_history_sender_address')
        : t('multichain_history_recipient_address');

    const networkValue = isSwap ? (
        <>
            {networkLabel(activity.fromChain)} <span className="text-textSecondary">→</span>{' '}
            {networkLabel(activity.toChain)}
        </>
    ) : (
        networkLabel(activity.fromChain)
    );
    const networkSub = isSwap ? undefined : tokenStandardLabel(primaryToken);

    const feeVisible = batteryFee === undefined && Boolean(activity.feeToken && activity.feeAmount);
    const comment = activityComment(activity);

    const explorer = explorerLinkForActivity(activity);
    const protocolName = protocolDisplayName(activity);

    return (
        <Modal isOpen={isOpen} onClose={onClose} mobileHeight="auto">
            <div className="flex flex-col items-center">
                {isSwap ? (
                    <div className="relative h-[72px] w-[136px]">
                        <TokenCircle
                            src={outImage}
                            chain={activity.fromChain}
                            className="absolute left-0 top-0 size-[72px] bg-backgroundContent"
                        />
                        <TokenCircle
                            src={inImage}
                            chain={activity.toChain}
                            className="absolute left-16 top-0 size-[72px] border-4 border-backgroundPage bg-backgroundContent"
                        />
                        {showsChainBadge(activity.outToken) && (
                            <ChainBadge
                                chain={activity.fromChain}
                                className="-bottom-1 left-[2px] size-[26px]"
                            />
                        )}
                        {showsChainBadge(activity.inToken) && (
                            <ChainBadge
                                chain={activity.toChain}
                                className="-bottom-1 right-[2px] size-[26px]"
                            />
                        )}
                    </div>
                ) : nft ? (
                    <div className="relative size-24">
                        <div className="size-24 overflow-hidden rounded-2xl bg-backgroundContent">
                            {nftPreviewUrl(nft, '500x500') && (
                                <img
                                    src={nftPreviewUrl(nft, '500x500')}
                                    alt=""
                                    className="size-full object-cover"
                                />
                            )}
                        </div>
                        <ChainBadge
                            chain={activity.fromChain}
                            className="-bottom-1 -right-1 size-8"
                        />
                    </div>
                ) : (
                    <div className="relative size-24">
                        <TokenCircle
                            src={primaryImage}
                            chain={activity.fromChain}
                            className="size-24 bg-backgroundContent"
                        />
                        {showsChainBadge(primaryToken) && (
                            <ChainBadge
                                chain={activity.fromChain}
                                className="-bottom-1 -right-1 size-8"
                            />
                        )}
                    </div>
                )}

                <div className="mt-5 flex flex-col items-center gap-1 px-8 text-center">
                    {nft ? (
                        <>
                            <h2 className="text-h2 text-textPrimary">
                                {nft.dns ?? nft.metadata?.name ?? 'NFT'}
                            </h2>
                            <NftCollectionLine
                                nft={nft}
                                className="justify-center text-body1 text-textSecondary"
                            />
                        </>
                    ) : (
                        <h2 className="text-h2 text-textPrimary">
                            {isSwap ? (
                                <>
                                    <div>
                                        <AmountTitle
                                            sign="−"
                                            amount={formatHistoryAmount(
                                                activity.outAmount ?? '0',
                                                activity.outToken?.decimals ?? 0
                                            )}
                                            symbol={
                                                activity.outToken
                                                    ? displayTokenSymbol(activity.outToken)
                                                    : ''
                                            }
                                            network={chainBadgeLabel(activity.fromChain)}
                                        />
                                    </div>
                                    <div>
                                        {pendingInAmount ? (
                                            <>
                                                <span
                                                    {...pendingMask({
                                                        w: 140,
                                                        h: 32,
                                                        r: 'var(--tk-rounding-full)'
                                                    })}
                                                    className="mr-2 inline-block h-8 w-[140px] align-middle"
                                                />
                                                <span className="text-textTertiary">
                                                    {chainBadgeLabel(activity.toChain)}
                                                </span>
                                            </>
                                        ) : (
                                            <AmountTitle
                                                sign="+"
                                                amount={formatHistoryAmount(
                                                    activity.inAmount ?? '0',
                                                    activity.inToken?.decimals ?? 0
                                                )}
                                                symbol={
                                                    activity.inToken
                                                        ? displayTokenSymbol(activity.inToken)
                                                        : ''
                                                }
                                                network={chainBadgeLabel(activity.toChain)}
                                            />
                                        )}
                                    </div>
                                </>
                            ) : (
                                <AmountTitle
                                    sign={isReceive ? '+' : '−'}
                                    amount={formatHistoryAmount(
                                        (isReceive ? activity.inAmount : activity.outAmount) ?? '0',
                                        primaryToken?.decimals ?? 0
                                    )}
                                    symbol={primaryToken ? displayTokenSymbol(primaryToken) : ''}
                                    network={chainBadgeLabel(
                                        isReceive ? activity.toChain : activity.fromChain
                                    )}
                                />
                            )}
                        </h2>
                    )}
                    {!nft && fiat(primaryUsd) && (
                        <div className="text-body1 text-textSecondary">{fiat(primaryUsd)}</div>
                    )}
                    <div className="text-body1 text-textSecondary">
                        {/* While pending, nothing has "swapped/sent" yet — show the
                            bare timestamp; the Pending line below names the state. */}
                        {isPending
                            ? formatHistoryDateTime(language, activity.blockTimeMs)
                            : t(dateKey, {
                                  date: formatHistoryDateTime(language, activity.blockTimeMs)
                              })}
                    </div>
                    {isFailed && (
                        <div className="text-body1 text-accentOrange">
                            {t('multichain_history_failed')}
                        </div>
                    )}
                    {isPending && (
                        <div className="flex items-center gap-1.5 text-body1 text-textSecondary">
                            {t('multichain_history_pending')}
                            <Loader size="small" className="text-iconSecondary" />
                        </div>
                    )}
                </div>

                <div className="mt-2 w-full px-4">
                    <div className="overflow-hidden rounded-medium [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                        {counterpartyName && (
                            <LabelValueCell
                                label={
                                    isReceive ? t('transaction_sender') : t('transaction_recipient')
                                }
                                value={counterpartyName}
                            />
                        )}
                        {counterparty && (
                            <Cell>
                                <button
                                    type="button"
                                    onClick={() =>
                                        sdk.copyToClipboard(
                                            formatMultichainAddress(
                                                counterparty,
                                                counterpartyChain
                                            ),
                                            t('copied')
                                        )
                                    }
                                    className="flex w-full flex-col gap-0.5 py-3 text-left"
                                >
                                    <span className="text-body2 text-textSecondary">
                                        {addressLabel}
                                    </span>
                                    <span className="break-all text-label1 text-textPrimary">
                                        {detailAddress(counterparty, counterpartyChain)}
                                    </span>
                                </button>
                            </Cell>
                        )}
                        <LabelValueCell
                            label={t('send_confirm_network')}
                            value={networkValue}
                            sub={networkSub}
                            last={
                                !feeVisible &&
                                batteryFee === undefined &&
                                !pendingFee &&
                                !comment &&
                                !protocolName
                            }
                        />
                        {pendingFee && (
                            <Cell last={!comment && !protocolName}>
                                <div className="flex items-center justify-between gap-2 py-4">
                                    <span
                                        {...pendingMask({ w: 40 })}
                                        className="text-body1 text-textSecondary"
                                    >
                                        0
                                    </span>
                                    <span
                                        {...pendingMask({ w: 170 })}
                                        className="text-label1 text-textPrimary"
                                    >
                                        0
                                    </span>
                                </div>
                            </Cell>
                        )}
                        {batteryFee !== undefined && (
                            <LabelValueCell
                                label={t('send_network_fee')}
                                value={t('send_fee_charges', { count: batteryFee })}
                                last={!comment && !protocolName}
                            />
                        )}
                        {feeVisible && (
                            <LabelValueCell
                                label={t('send_network_fee')}
                                value={`${formatHistoryAmount(
                                    activity.feeAmount as string,
                                    activity.feeToken?.decimals ?? 0
                                )} ${
                                    activity.feeToken ? displayTokenSymbol(activity.feeToken) : ''
                                }`}
                                sub={fiat(activity.feeAmountUsd)}
                                last={!comment && !protocolName}
                            />
                        )}
                        {comment && (
                            <LabelValueCell
                                label={t('send_comment')}
                                value={comment}
                                last={!protocolName}
                            />
                        )}
                        {protocolName && (
                            <LabelValueCell
                                label={t('multichain_history_protocol')}
                                value={protocolName}
                                last
                            />
                        )}
                    </div>
                </div>

                {explorer ? (
                    <ExplorerButton explorer={explorer} />
                ) : (
                    isPending && (
                        <span
                            {...pendingMask({ w: 210, h: 40, r: 'var(--tk-rounding-full)' })}
                            className="mt-4 block h-10 w-[210px]"
                        />
                    )
                )}
            </div>
        </Modal>
    );
};
