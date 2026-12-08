import { FC, useState } from 'react';

import { MultichainActivity } from '@tonkeeper/core/dist/service/multichainActivityService';
import {
    perpsActivityKind,
    perpsMetaOf
} from '@tonkeeper/core/dist/service/multichainPerpsActivity';
import { perpsMarketIdFromAssetId } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import {
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsPriceChange
} from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useTranslation } from '../../../../hooks/translation';
import { useDateTimeFormat } from '../../../../hooks/useDateTimeFormat';
import { Modal } from '../../../../primitives/Modal';
import { usePerpsMarketDetails } from '../../../../state/perps/usePerpsMarkets';
import { useActiveAccount } from '../../../../state/wallet';
import { PerpsShareSheet } from '../perps/share/PerpsShareSheet';
import { isPerpsClosingKind, isPerpsFundingKind } from './perps-history-detail-utils';
import { PerpsFundingDetail } from './PerpsFundingDetail';
import { PerpsPositionEventDetail } from './PerpsPositionEventDetail';

/**
 * The detail sheet of a perps row. Share closes the sheet and opens the
 * share card of the closed trade in its place.
 */
export const PerpsHistoryDetail: FC<{
    activity: MultichainActivity;
    isOpen: boolean;
    onClose: () => void;
}> = ({ activity, isOpen, onClose }) => {
    const { t } = useTranslation();
    const formatDate = useDateTimeFormat();
    const account = useActiveAccount();
    const [isSharing, setIsSharing] = useState(false);

    const kind = perpsActivityKind(activity) ?? 'closed';
    const meta = perpsMetaOf(activity);
    const marketId = meta.assetId ? perpsMarketIdFromAssetId(meta.assetId) : undefined;
    const { data: market } = usePerpsMarketDetails(isPerpsFundingKind(kind) ? undefined : marketId);

    if (isPerpsFundingKind(kind)) {
        return (
            <Modal isOpen={isOpen} onClose={onClose} mobileHeight="auto">
                <PerpsFundingDetail
                    activity={activity}
                    kind={kind}
                    walletName={account.name}
                    walletEmoji={account.emoji}
                />
            </Modal>
        );
    }

    const { side, entryPrice, closePrice } = meta;
    const share =
        isPerpsClosingKind(kind) && side && entryPrice && closePrice
            ? { side, entryPrice, closePrice }
            : undefined;
    const resultPct = Number(meta.resultPct ?? 0);
    const closeShare = () => {
        setIsSharing(false);
        onClose();
    };

    return (
        <>
            <Modal isOpen={isOpen && !isSharing} onClose={onClose} mobileHeight="auto">
                <PerpsPositionEventDetail
                    activity={activity}
                    kind={kind}
                    image={market?.image}
                    sizeDecimals={market?.market.sizeDecimals}
                    onShare={share ? () => setIsSharing(true) : undefined}
                />
            </Modal>
            {share && (
                <PerpsShareSheet
                    isOpen={isOpen && isSharing}
                    onClose={closeShare}
                    fileName={`keeper-${meta.symbol ?? 'perps'}-${share.side}`.toLowerCase()}
                    content={{
                        name: market?.name ?? meta.symbol ?? '',
                        image: market?.image,
                        tags: [
                            ...(meta.leverage !== undefined
                                ? [formatPerpsLeverage(meta.leverage)]
                                : []),
                            t(share.side === 'long' ? 'perps_long' : 'perps_short')
                        ],
                        result: formatPerpsPriceChange(resultPct),
                        tone: resultPct < 0 ? 'down' : 'up',
                        items: [
                            {
                                label: t('perps_chart_entry'),
                                value: formatPerpsPrice(share.entryPrice)
                            },
                            {
                                label: t('perps_chart_close'),
                                value: formatPerpsPrice(share.closePrice)
                            },
                            {
                                label: t('perps_share_date'),
                                value: formatDate(activity.blockTimeMs, {
                                    day: 'numeric',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit'
                                })
                            }
                        ]
                    }}
                />
            )}
        </>
    );
};
