import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { PerpsDepositAmountScreen } from './PerpsDepositAmountScreen';
import { PerpsDepositAsset } from './PerpsDepositAssetCell';
import { PerpsDepositAssetSheet } from './PerpsDepositAssetSheet';
import { PerpsDepositQuoteView } from './PerpsDepositQuoteSummary';

export const PERPS_DEPOSIT_STORY_ASSETS: PerpsDepositAsset[] = [
    {
        assetId: 'ton/mainnet/jetton/EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs',
        symbol: 'USD₮',
        decimals: 6,
        balance: new BigNumber('3906'),
        price: new BigNumber('0.999')
    },
    {
        assetId: 'ton/mainnet/coin',
        symbol: 'GRAM',
        decimals: 9,
        balance: new BigNumber('2345'),
        price: new BigNumber('2.0359')
    }
];

const QUOTES: Record<string, PerpsDepositQuoteView> = {
    loading: { kind: 'loading' },
    unavailable: { kind: 'unavailable' },
    ready: { kind: 'ready', toAccount: '$707.19', fees: '$0.5' },
    'ready-no-fees': { kind: 'ready', toAccount: '$712.56' }
};

/** The amount screen over fixed assets; the quote state is chosen by name. */
export const PerpsDepositAmountStory: FC<{
    quote?: keyof typeof QUOTES;
    minimum?: string;
    choosing?: boolean;
}> = ({ quote = 'ready', minimum, choosing = false }) => {
    const [result, setResult] = useState('');
    const [sheetOpen, setSheetOpen] = useState(choosing);
    const [asset, setAsset] = useState(PERPS_DEPOSIT_STORY_ASSETS[1]);

    return (
        <div data-testid="perps-deposit-story" data-result={result}>
            <PerpsDepositAmountScreen
                key={asset.assetId}
                isOpen
                onClose={() => setResult('closed')}
                asset={asset}
                maxAmount={asset.balance}
                getAmountError={amount => {
                    if (amount.gt(asset.balance)) return 'Insufficient balance';
                    if (minimum && amount.lt(minimum)) return `Minimum deposit is ${minimum}`;
                    return undefined;
                }}
                quote={QUOTES[quote]}
                onChooseAsset={() => setSheetOpen(true)}
                onAddFunds={() => setResult('add-funds')}
                onReview={(amount, isMax) => setResult(`${amount.toFixed()}:${isMax}`)}
            />
            <PerpsDepositAssetSheet
                isOpen={sheetOpen}
                onClose={() => setSheetOpen(false)}
                assets={PERPS_DEPOSIT_STORY_ASSETS}
                selectedAssetId={asset.assetId}
                onSelect={next => {
                    setAsset(next);
                    setSheetOpen(false);
                }}
            />
        </div>
    );
};
