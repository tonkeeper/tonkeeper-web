import { FC, useState } from 'react';

import { ConfirmActionResult } from '../../../../../components/shared/ConfirmActionResult';
import { Button } from '../../../../../primitives';
import { Modal } from '../../../../../primitives/Modal';
import { PerpsDepositConfirmView, PerpsDepositConfirmViewProps } from './PerpsDepositConfirmView';

const VARIANTS: Record<string, Partial<PerpsDepositConfirmViewProps>> = {
    ready: {},
    loading: {
        toAccount: undefined,
        minReceived: undefined,
        fee: undefined,
        arrivalMinutes: undefined
    },
    'fee-in-coin': {
        fee: {
            value: '≈ 0.012 GRAM',
            sub: '+ $0.5',
            hint: 'Network fee ≈ $0.3 + 0.012 GRAM\nProvider fee ≈ $0.2'
        }
    },
    'fee-unknown': { fee: { value: '—' }, arrivalMinutes: undefined },
    'fee-unknown-approval': { fee: { value: '—' }, arrivalMinutes: undefined },
    error: { error: 'Insufficient GRAM to pay the network fee' },
    'first-deposit': {
        arrivalNote: 'Includes one-time account activation'
    },
    long: {
        walletName: 'A wallet with a very long name that does not fit the row',
        amount: '89 898 989 898 989 898 989.898989898 GRAM',
        amountFiat: '$183 025 352 535 253 525 353.53',
        toAccount: '$183 025 352 535 253 525 353.53',
        minReceived: '$183 025 352 535 253 525 353.53',
        error: 'Another deposit is creating your Perps account. Try again once it arrives.'
    }
};

/** The confirmation over fixed values; the variant is chosen by name. */
export const PerpsDepositConfirmStory: FC<{
    variant?: keyof typeof VARIANTS;
    status?: 'idle' | 'sending' | 'done';
}> = ({ variant = 'ready', status = 'idle' }) => {
    const [accepted, setAccepted] = useState(false);
    const needsAcknowledgement = variant === 'fee-unknown-approval';
    return (
        <Modal isOpen onClose={() => undefined} onBack={() => undefined} variant="content">
            <PerpsDepositConfirmView
                assetId="ton/mainnet/coin"
                symbol="GRAM"
                walletName="Main"
                walletEmoji="🙃"
                amount="350 GRAM"
                amountFiat="$712.56"
                toAccount="$707.19"
                minReceived="$707.19"
                fee={{ value: '≈ $0.82', hint: 'Network fee ≈ $0.62\nProvider fee ≈ $0.2' }}
                arrivalMinutes={2}
                {...VARIANTS[variant]}
                feeAcknowledgement={
                    needsAcknowledgement
                        ? {
                              warning: 'The network fee is unknown until the approval is sent.',
                              label: 'I accept the unknown network fee',
                              checked: accepted,
                              onChange: setAccepted
                          }
                        : undefined
                }
                action={
                    status === 'done' ? (
                        <ConfirmActionResult variant="done" label="Done" />
                    ) : (
                        <Button
                            variant="primaryBlue"
                            size="large"
                            fullWidth
                            loading={status === 'sending'}
                            disabled={
                                variant === 'loading' ||
                                variant === 'error' ||
                                (needsAcknowledgement && !accepted)
                            }
                        >
                            Confirm
                        </Button>
                    )
                }
            />
        </Modal>
    );
};
