import { useState } from 'react';

import { PerpsOrderType } from './PerpsOrderTitle';
import { PerpsOrderTypeSheet } from './PerpsOrderTypeSheet';

/** The order type sheet; what was picked is on the wrapper. */
export const PerpsOrderTypeSheetStory = ({
    orderType = 'market'
}: {
    orderType?: PerpsOrderType;
}) => {
    const [picked, setPicked] = useState('');
    return (
        <div data-testid="order-type-story" data-picked={picked}>
            <PerpsOrderTypeSheet
                isOpen
                onClose={() => setPicked('closed')}
                orderType={orderType}
                onSelect={setPicked}
            />
        </div>
    );
};
