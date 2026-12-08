import { FC } from 'react';

import { MultichainActivity } from '@tonkeeper/core/dist/service/multichainActivityService';
import { perpsMetaOf } from '@tonkeeper/core/dist/service/multichainPerpsActivity';
import { formatPerpsLeverage } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useTranslation } from '../../../../hooks/translation';
import IcShareArrow16 from '../../../../icons/components/IcShareArrow16';
import { Button } from '../../../../primitives';
import { TokenImage } from '../TokenImage';
import { PerpsTag } from '../perps/PerpsTag';
import { formatHistoryDateTime } from './multichain-history-utils';
import { LabelValueCell } from './MultichainHistoryDetailParts';
import {
    perpsDetailsDateKey,
    perpsEventAmount,
    perpsEventRows,
    PerpsPositionEventKind
} from './perps-history-detail-utils';

/**
 * A position event: the market, its margin or result, the side and leverage
 * tags, and the figures behind it. A close with both prices known can be
 * shared.
 */
export const PerpsPositionEventDetail: FC<{
    activity: MultichainActivity;
    kind: PerpsPositionEventKind;
    image?: string;
    sizeDecimals?: number;
    onShare?: () => void;
}> = ({ activity, kind, image, sizeDecimals, onShare }) => {
    const {
        t,
        i18n: { language }
    } = useTranslation();
    const meta = perpsMetaOf(activity);
    const amount = perpsEventAmount(activity, kind);
    const rows = perpsEventRows(activity, kind, sizeDecimals);
    const date = formatHistoryDateTime(language, activity.blockTimeMs);
    const hasTags = meta.leverage !== undefined || meta.side !== undefined;

    return (
        <div className="flex flex-col items-center">
            <TokenImage
                src={image}
                fallback={
                    <span className="flex size-full items-center justify-center rounded-full bg-backgroundContentTint text-h2 text-textSecondary">
                        {meta.symbol?.charAt(0).toUpperCase()}
                    </span>
                }
                className="size-24 bg-backgroundContent"
            />

            <div className="mt-5 flex flex-col items-center gap-1 px-8 text-center">
                {amount && <h2 className="text-h2 text-textPrimary">{amount}</h2>}
                <div className="text-body1 text-textSecondary">
                    {t(perpsDetailsDateKey(kind, meta.side), { date })}
                </div>
                {hasTags && (
                    <div className="flex items-center gap-1 pt-1">
                        {meta.leverage !== undefined && (
                            <PerpsTag>{formatPerpsLeverage(meta.leverage)}</PerpsTag>
                        )}
                        {meta.side && (
                            <PerpsTag tone={meta.side === 'long' ? 'up' : 'down'}>
                                {t(meta.side === 'long' ? 'perps_long' : 'perps_short')}
                            </PerpsTag>
                        )}
                    </div>
                )}
            </div>

            {rows.length > 0 && (
                <div className="mt-4 w-full px-4">
                    <div className="overflow-hidden rounded-medium">
                        {rows.map((row, index) => (
                            <LabelValueCell
                                key={row.labelKey}
                                label={t(row.labelKey)}
                                value={row.value}
                                sub={row.sub}
                                last={index === rows.length - 1}
                            />
                        ))}
                    </div>
                </div>
            )}

            {onShare && (
                <Button
                    variant="secondary"
                    size="small"
                    className="mt-4"
                    leftIcon={<IcShareArrow16 className="size-4" />}
                    onClick={onShare}
                >
                    {t('perps_position_share')}
                </Button>
            )}
        </div>
    );
};
