import { useState } from 'react';

import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { PerpsOpenPositions } from './PerpsOpenPositions';

/** The open positions block at the mockup's width; the market opened is on the wrapper. */
export const PerpsOpenPositionsStory = ({ positions }: { positions: PerpsPositionSummary[] }) => {
    const [opened, setOpened] = useState('');
    return (
        <div
            className="w-[390px] bg-backgroundPage px-4"
            data-testid="positions"
            data-opened={opened}
        >
            <PerpsOpenPositions positions={positions} onOpen={id => setOpened(String(id))} />
        </div>
    );
};
