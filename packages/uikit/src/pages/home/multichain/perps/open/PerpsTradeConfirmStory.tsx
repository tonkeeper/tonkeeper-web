import { FC, useState } from 'react';

import { ConfirmActionResult } from '../../../../../components/shared/ConfirmActionResult';
import { Button } from '../../../../../primitives';
import { Modal } from '../../../../../primitives/Modal';
import { PerpsTradeConfirmView, PerpsTradeConfirmViewProps } from './PerpsTradeConfirmView';

const VARIANTS: Record<string, Partial<PerpsTradeConfirmViewProps>> = {
    ready: {},
    loading: {
        youPay: undefined,
        entryPrice: undefined,
        liquidationPrice: undefined,
        size: undefined,
        sizeInBase: undefined,
        fee: undefined
    },
    'without-auto-close': { autoClose: undefined },
    'no-liquidation': { liquidationPrice: null },
    short: { side: 'short' },
    error: { error: 'Not enough market liquidity to fill this size.' },
    long: {
        symbol: 'A_MARKET_WITH_A_VERY_LONG_NAME_THAT_WRAPS',
        youPay: '$183 025 352 535 253 525 353.53',
        entryPrice: '$183 025 352 535 253 525 353.53',
        liquidationPrice: '$183 025 352 535 253 525 353.53',
        size: '$183 025 352 535 253 525 353.53',
        sizeInBase: '89 898 989 898 989 898 989.898989898 BTC',
        error: 'Your previous order on this market is still being processed.'
    }
};

/** The trade confirmation over fixed values; the variant is chosen by name. */
export const PerpsTradeConfirmStory: FC<{
    variant?: keyof typeof VARIANTS;
    status?: 'idle' | 'sending' | 'done';
}> = ({ variant = 'ready', status = 'idle' }) => {
    const [result, setResult] = useState('');
    return (
        <div data-testid="perps-confirm-story" data-result={result}>
            <Modal
                isOpen
                onClose={() => setResult('closed')}
                onBack={() => setResult('back')}
                variant="content"
            >
                <PerpsTradeConfirmView
                    side="long"
                    symbol="BTC"
                    youPay="$20.00"
                    entryPrice="$66 541.70"
                    leverage="27x"
                    liquidationPrice="$64 141.75"
                    size="$540.00"
                    sizeInBase="0.00781 BTC"
                    fee={{ value: '≈ $0.5', hint: 'The venue takes 0.05% of the size.' }}
                    autoClose={{
                        takeProfit: { text: 'TP 68.1K' },
                        stopLoss: { text: 'SL 64.7K' }
                    }}
                    onChangeAutoClose={() => setResult('auto-close')}
                    {...VARIANTS[variant]}
                    action={
                        status === 'done' ? (
                            <ConfirmActionResult variant="done" label="Done" />
                        ) : (
                            <Button
                                variant="primaryBlue"
                                size="large"
                                fullWidth
                                loading={status === 'sending'}
                                disabled={variant === 'loading' || variant === 'error'}
                                onClick={() => setResult('confirm')}
                            >
                                Confirm
                            </Button>
                        )
                    }
                />
            </Modal>
        </div>
    );
};
