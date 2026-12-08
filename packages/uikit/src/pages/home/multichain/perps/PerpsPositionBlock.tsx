import { FC, useState } from 'react';

import {
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsPriceChange,
    formatPerpsSignedPercent,
    formatPerpsToken,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../hooks/translation';
import IcShareArrow16 from '../../../../icons/components/IcShareArrow16';
import IcSwap16 from '../../../../icons/components/IcSwap16';
import { cn } from '../../../../libs/css';
import { SkeletonScope, useSkeletonMask } from '../../../../primitives';
import { ListTitle } from '../ListTitle';
import { diffColorClass } from '../multichain-utils';
import { MultichainDetailCell } from '../MultichainDetailCell';
import { PerpsActionRow } from './PerpsActionRow';
import { PerpsHintedLabel } from './PerpsHintedLabel';
import { PerpsSkeletonValue } from './PerpsSkeletonValue';
import { PerpsTag } from './PerpsTag';

const signedUsd = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatPerpsUsd(Math.abs(value))}`;

const CARD =
    'rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]';

/**
 * `Your position` on a market page: what the position is worth with its
 * profit or loss, then its size, liquidation, mark and entry prices and the
 * funding paid, and the rows that change it. Unset `position` is the loading
 * look: the titles, labels and rows, and a bar for each value.
 */
export const PerpsPositionBlock: FC<{
    position: PerpsPositionSummary | undefined;
    /** The live mark price; the position's own is used until one arrives. */
    markPrice?: number;
    /** The market's base asset, such as `BTC`. */
    symbol: string;
    sizeDecimals: number;
    onShare?: () => void;
    onAdjustMargin?: () => void;
    onSetAutoClose?: () => void;
    /** A take profit or stop loss rests on the position: the Orders block offers them instead. */
    hasAutoClose?: boolean;
}> = ({
    position,
    markPrice,
    symbol,
    sizeDecimals,
    onShare,
    onAdjustMargin,
    onSetAutoClose,
    hasAutoClose
}) => {
    const { t } = useTranslation();
    const [sizeInBase, setSizeInBase] = useState(false);
    const loading = position === undefined;
    const mask = useSkeletonMask(loading);

    const mark = markPrice ?? position?.markPrice;
    const pnl = position?.unrealizedPnlUsd ?? 0;
    const margin = position?.marginUsd ?? 0;
    const roi = position?.roiPercent ?? (margin > 0 ? (pnl / margin) * 100 : 0);
    const liquidation = position?.liquidationPrice ?? 0;
    const liquidationDistance =
        mark && liquidation > 0 ? ((liquidation - mark) / mark) * 100 : undefined;
    const funding = position ? position.fundingPaidUsd : 0;

    return (
        <SkeletonScope loading={false}>
            <section className="flex flex-col px-4 pb-4">
                <ListTitle
                    title={t('perps_position_title')}
                    right={
                        <button
                            type="button"
                            onClick={onShare}
                            className="flex cursor-pointer items-center gap-1.5 text-body2 text-textAccent transition-opacity duration-100 hover:opacity-80"
                        >
                            <IcShareArrow16 className="size-4" />
                            {t('perps_position_share')}
                        </button>
                    }
                />

                <div className={cn(CARD, 'mb-2 flex items-start gap-2 p-4')}>
                    <div className="flex min-w-0 flex-1 flex-col">
                        <span
                            {...mask({ w: 79, h: 24, r: 12 })}
                            className="truncate text-h2 text-textPrimary"
                        >
                            {formatPerpsUsd(position?.equityUsd ?? 0)}
                        </span>
                        <span
                            className={cn(
                                'flex gap-2 whitespace-nowrap text-body2',
                                diffColorClass(String(pnl))
                            )}
                        >
                            <span {...mask({ w: 47 })} className="min-w-0 truncate">
                                {signedUsd(pnl)}
                            </span>
                            <span {...mask({ w: 47 })} className={cn(!loading && 'opacity-[0.48]')}>
                                {formatPerpsPriceChange(roi)}
                            </span>
                        </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 py-0.5">
                        {position ? (
                            <>
                                {position.leverage !== undefined && (
                                    <PerpsTag>{formatPerpsLeverage(position.leverage)}</PerpsTag>
                                )}
                                <PerpsTag tone={position.side === 'long' ? 'up' : 'down'}>
                                    {t(position.side === 'long' ? 'perps_long' : 'perps_short')}
                                </PerpsTag>
                            </>
                        ) : (
                            <>
                                <PerpsSkeletonValue w={27} h={16} r={4} />
                                <PerpsSkeletonValue w={38} h={16} r={4} />
                            </>
                        )}
                    </div>
                </div>

                <div className={cn(CARD, 'mb-2')}>
                    <MultichainDetailCell
                        label={
                            <PerpsHintedLabel
                                label={t('perps_confirm_size')}
                                hint={t('perps_position_size_hint')}
                            />
                        }
                        value={
                            position ? (
                                <button
                                    type="button"
                                    onClick={() => setSizeInBase(shown => !shown)}
                                    className="inline-flex max-w-full cursor-pointer items-center justify-end gap-2"
                                >
                                    <span className="min-w-0 truncate">
                                        {sizeInBase
                                            ? formatPerpsToken(
                                                  position.baseSize,
                                                  symbol,
                                                  sizeDecimals
                                              )
                                            : formatPerpsUsd(position.notionalUsd)}
                                    </span>
                                    <IcSwap16 className="size-4 shrink-0 text-iconSecondary" />
                                </button>
                            ) : (
                                <span className="inline-flex items-center justify-end gap-2">
                                    <PerpsSkeletonValue w={35} />
                                    <IcSwap16 className="size-4 shrink-0 text-iconSecondary" />
                                </span>
                            )
                        }
                    />
                    <MultichainDetailCell
                        label={
                            <span className="flex max-w-[200px] flex-col">
                                <PerpsHintedLabel
                                    label={t('perps_open_liquidation_price')}
                                    hint={t('perps_position_liquidation_hint')}
                                />
                                {(loading || liquidationDistance !== undefined) && (
                                    <span
                                        {...mask({ w: 165 })}
                                        className="truncate text-body2 text-textTertiary"
                                    >
                                        {liquidationDistance !== undefined &&
                                            t('perps_position_liquidation_distance', {
                                                percent: formatPerpsSignedPercent(
                                                    Math.round(liquidationDistance * 10) / 10
                                                )
                                            })}
                                    </span>
                                )}
                            </span>
                        }
                        value={
                            loading ? (
                                <PerpsSkeletonValue w={88} />
                            ) : liquidation > 0 ? (
                                formatPerpsPrice(liquidation)
                            ) : (
                                '—'
                            )
                        }
                    />
                    <MultichainDetailCell
                        label={
                            <PerpsHintedLabel
                                label={t('perps_position_mark_price')}
                                hint={t('perps_position_mark_price_hint')}
                            />
                        }
                        value={
                            loading ? (
                                <PerpsSkeletonValue w={88} />
                            ) : mark ? (
                                formatPerpsPrice(mark)
                            ) : (
                                '—'
                            )
                        }
                    />
                    <MultichainDetailCell
                        label={
                            <PerpsHintedLabel
                                label={t('perps_confirm_entry_price')}
                                hint={t('perps_position_entry_price_hint')}
                            />
                        }
                        value={
                            position ? (
                                formatPerpsPrice(position.entryPrice)
                            ) : (
                                <PerpsSkeletonValue w={88} />
                            )
                        }
                        last={funding === undefined}
                    />
                    {funding !== undefined && (
                        <MultichainDetailCell
                            label={
                                <PerpsHintedLabel
                                    label={t('perps_funding')}
                                    hint={t('perps_funding_hint')}
                                />
                            }
                            value={loading ? <PerpsSkeletonValue w={53} /> : signedUsd(funding)}
                            last
                        />
                    )}
                </div>

                <div className="overflow-hidden rounded-medium bg-backgroundContent">
                    <PerpsActionRow
                        label={t('perps_position_adjust_margin')}
                        onClick={onAdjustMargin}
                        last={hasAutoClose}
                    />
                    {!hasAutoClose && (
                        <PerpsActionRow
                            label={t('perps_position_set_auto_close')}
                            onClick={onSetAutoClose}
                            last
                        />
                    )}
                </div>
            </section>
        </SkeletonScope>
    );
};
