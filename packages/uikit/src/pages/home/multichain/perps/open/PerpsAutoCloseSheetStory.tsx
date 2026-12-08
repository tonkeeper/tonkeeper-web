import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { PerpsAutoCloseSheet } from './PerpsAutoCloseSheet';

const price = (value: string | undefined) => (value ? new BigNumber(value) : undefined);

/** The Auto Close sheet over a fixed market; the prices it applied are on the wrapper. */
export const PerpsAutoCloseSheetStory: FC<{
    side?: 'long' | 'short';
    takeProfit?: string;
    stopLoss?: string;
    liquidationPrice?: string;
}> = ({ side = 'long', takeProfit, stopLoss, liquidationPrice }) => {
    const [applied, setApplied] = useState('');
    return (
        <div data-testid="auto-close-story" data-applied={applied}>
            <PerpsAutoCloseSheet
                isOpen
                onClose={() => setApplied('closed')}
                side={side}
                referencePrice={new BigNumber('66141.7')}
                leverage={20}
                priceDecimals={1}
                liquidationPrice={price(liquidationPrice)}
                margin={new BigNumber(20000)}
                value={{ takeProfitPrice: price(takeProfit), stopLossPrice: price(stopLoss) }}
                onApply={next =>
                    setApplied(
                        `${next.takeProfitPrice?.toFixed() ?? '-'}/${
                            next.stopLossPrice?.toFixed() ?? '-'
                        }`
                    )
                }
            />
        </div>
    );
};
