import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { PerpsWithdrawAmountScreen } from './PerpsWithdrawAmountScreen';

/** The withdraw amount screen over a fixed balance and asset; what it reported is on the wrapper. */
export const PerpsWithdrawAmountStory: FC<{
    available?: string;
    initialAmount?: string;
    withoutPrice?: boolean;
}> = ({ available = '712.56', initialAmount, withoutPrice }) => {
    const [result, setResult] = useState('');
    return (
        <div data-testid="withdraw-story" data-result={result}>
            <PerpsWithdrawAmountScreen
                isOpen
                onClose={() => setResult('closed')}
                available={new BigNumber(available)}
                minimum={new BigNumber(1)}
                asset={{
                    assetId:
                        'ton/mainnet/jetton/0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe',
                    symbol: 'USD₮',
                    decimals: 6,
                    balance: new BigNumber('3906'),
                    price: withoutPrice ? undefined : new BigNumber('0.999')
                }}
                initialAmount={initialAmount}
                onChooseAsset={() => setResult('asset')}
                onReview={amount => setResult(`review:${amount.toFixed()}`)}
            />
        </div>
    );
};
