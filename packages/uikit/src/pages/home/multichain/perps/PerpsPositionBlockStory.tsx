import { useState } from 'react';

import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { PerpsPositionBlock } from './PerpsPositionBlock';

/** The position block at the mockup's width; the row pressed is on the wrapper. */
export const PerpsPositionBlockStory = ({
    position
}: {
    position: PerpsPositionSummary | undefined;
}) => {
    const [pressed, setPressed] = useState('');
    return (
        <div className="w-[390px] bg-backgroundPage" data-testid="position" data-pressed={pressed}>
            <PerpsPositionBlock
                position={position}
                symbol="BTC"
                sizeDecimals={5}
                onShare={() => setPressed('share')}
                onAdjustMargin={() => setPressed('margin')}
                onSetAutoClose={() => setPressed('auto-close')}
            />
        </div>
    );
};
