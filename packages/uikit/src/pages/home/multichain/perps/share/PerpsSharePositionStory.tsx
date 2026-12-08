import { FC } from 'react';

import { PerpsSharePosition } from './PerpsSharePosition';

/** 25 Jan 2026, 14:10 UTC. */
const AT = 1769350200000;

/** The share sheet over a fixed BTC position; the result and the name are props. */
export const PerpsSharePositionStory: FC<{
    roiPercent?: number;
    side?: 'long' | 'short';
    name?: string;
    leverage?: number;
}> = ({ roiPercent = 128.97, side = 'long', name = 'Bitcoin', leverage = 40 }) => (
    <PerpsSharePosition
        isOpen
        onClose={() => undefined}
        name={name}
        at={AT}
        markPrice={roiPercent < 0 ? 35541 : 120541}
        position={{
            positionId: '1',
            marketId: 1,
            symbol: 'BTC',
            side,
            baseSize: 0.00781,
            notionalUsd: 540,
            marginUsd: 20,
            equityUsd: 45.79,
            leverage,
            roiPercent,
            entryPrice: 66541,
            liquidationPrice: 64141.75,
            unrealizedPnlUsd: 25.79,
            realizedPnlUsd: 0
        }}
    />
);
