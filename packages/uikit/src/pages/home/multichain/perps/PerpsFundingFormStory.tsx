import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { PerpsFundingFeeLine } from './PerpsFundingForm';
import { PerpsDepositForm } from './deposit/PerpsDepositForm';
import { PerpsDepositAsset } from './deposit/PerpsDepositAssetCell';
import { PerpsWithdrawForm } from './withdraw/PerpsWithdrawForm';

const ASSET: PerpsDepositAsset = {
    assetId: 'ton/mainnet/jetton/EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs',
    symbol: 'USD₮',
    decimals: 6,
    balance: new BigNumber('1000'),
    price: new BigNumber('1')
};

const FEES: Record<string, PerpsFundingFeeLine> = {
    ready: { kind: 'ready', text: 'Fee ≈ $0.17' },
    loading: { kind: 'loading' },
    noQuote: { kind: 'message', text: 'Couldn’t get a quote. Change amount', tone: 'error' },
    offline: { kind: 'message', text: 'No internet connection.', tone: 'error' }
};

/** Deposit form with a fixed quote; the result of the last tap is on the wrapper. */
export const PerpsDepositFormStory: FC<{ fee?: keyof typeof FEES; balance?: string }> = ({
    fee = 'ready',
    balance = '1000'
}) => {
    const [result, setResult] = useState('');
    return (
        <div data-testid="story" data-result={result}>
            <PerpsDepositForm
                isOpen
                onClose={() => undefined}
                asset={{ ...ASSET, balance: new BigNumber(balance) }}
                maxAmount={new BigNumber(balance)}
                amountError={typed => (typed.gt(balance) ? 'Insufficient balance' : undefined)}
                onAmountChange={() => undefined}
                onChooseAsset={() => undefined}
                onAddFunds={() => setResult('add-funds')}
                toAmount="≈ $99.9"
                rate="1 USD₮ ≈ $0.999"
                perpsBalance="$12"
                fee={FEES[fee]}
                onFeeClick={() => setResult('details')}
                payable={fee === 'ready'}
                sending={false}
                onDeposit={amount => setResult(`deposit:${amount.toFixed()}`)}
            />
        </div>
    );
};

export const PerpsWithdrawFormStory: FC = () => {
    const [result, setResult] = useState('');
    return (
        <div data-testid="story" data-result={result}>
            <PerpsWithdrawForm
                isOpen
                onClose={() => undefined}
                available={new BigNumber('700')}
                minimum={new BigNumber('1')}
                asset={ASSET}
                onAmountChange={() => undefined}
                onChooseAsset={() => undefined}
                payout="≈ 99.9 USD₮"
                fee={FEES.ready}
                onFeeClick={() => setResult('details')}
                payable
                sending={false}
                onWithdraw={amount => setResult(`withdraw:${amount.toFixed()}`)}
            />
        </div>
    );
};
