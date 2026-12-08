import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { PerpsOpenFormScreen } from './PerpsOpenFormScreen';

/** The Open form over fixed market values. */
export const PerpsOpenFormStory: FC<{
    side?: 'long' | 'short';
    available?: string;
    minimumMargin?: string;
    autoClose?: string;
    limitPrice?: string;
    withoutPrice?: boolean;
}> = ({
    side = 'long',
    available = '712.56',
    minimumMargin = '1',
    autoClose,
    limitPrice,
    withoutPrice
}) => {
    const [result, setResult] = useState('');
    return (
        <div data-testid="perps-open-story" data-result={result}>
            <PerpsOpenFormScreen
                isOpen
                onClose={() => setResult('closed')}
                side={side}
                symbol="BTC"
                sizeDecimals={5}
                price={withoutPrice ? undefined : new BigNumber('66141.7')}
                available={new BigNumber(available)}
                leverage={27}
                minimumMargin={new BigNumber(minimumMargin)}
                limitPrice={limitPrice ? new BigNumber(limitPrice) : undefined}
                autoClose={autoClose}
                onChangeOrderType={() => setResult('order-type')}
                onChangeLimitPrice={() => setResult('limit-price')}
                onChangeLeverage={() => setResult('leverage')}
                onChangeAutoClose={() => setResult('auto-close')}
                onDeposit={() => setResult('deposit')}
                onReview={margin => setResult(`review:${margin.toFixed()}`)}
            />
        </div>
    );
};
