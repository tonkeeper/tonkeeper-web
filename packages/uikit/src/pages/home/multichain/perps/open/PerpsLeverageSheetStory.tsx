import { useState } from 'react';

import { PerpsLeverageSheet } from './PerpsLeverageSheet';

/** The leverage sheet over fixed values; what it applied is on the wrapper. */
export const PerpsLeverageSheetStory = ({
    leverage = 27,
    maxLeverage = 50,
    withPrice = false
}: {
    leverage?: number;
    maxLeverage?: number;
    withPrice?: boolean;
}) => {
    const [applied, setApplied] = useState('');
    return (
        <div data-testid="leverage-story" data-applied={applied}>
            <PerpsLeverageSheet
                isOpen
                onClose={() => setApplied('closed')}
                leverage={leverage}
                maxLeverage={maxLeverage}
                liquidationPrice={withPrice ? '$64 141.75' : null}
                onApply={value => setApplied(String(value))}
            />
        </div>
    );
};
