import { FC } from 'react';

import { PerpsFundingDetailsSheet } from './PerpsFundingDetailsSheet';
import { PerpsFundingStepsSheet } from './PerpsFundingStepsSheet';
import { PerpsPriceChangedAlert } from './PerpsPriceChangedAlert';

const DETAILS_ROWS = [
    { label: 'To perps account', value: '≈ $99.83' },
    { label: 'Fees', value: '≈ $0.17', sub: '0.00005 ETH' },
    { label: 'Arrival time', value: 'Up to 2 min' }
];
const DETAILS_NOTES = ['The minimum deposit is $10.'];

export const PerpsFundingDetailsSheetStory: FC<{
    disabled?: boolean;
    onClick?: () => void;
}> = ({ disabled, onClick = () => undefined }) => (
    <PerpsFundingDetailsSheet
        isOpen
        onClose={() => undefined}
        title="Deposit details"
        rows={DETAILS_ROWS}
        notes={DETAILS_NOTES}
        action={{ label: 'Deposit', disabled, onClick }}
    />
);

const STEPS = [
    { label: 'Sent from your wallet', state: 'done' },
    { label: 'Crossing the network', state: 'active' },
    { label: 'Credited to perps', state: 'pending' }
] as const;

export const PerpsFundingStepsSheetStory: FC = () => (
    <PerpsFundingStepsSheet
        isOpen
        onClose={() => undefined}
        title="Deposit steps"
        steps={STEPS}
        help="It takes a few minutes."
    />
);

export const PerpsPriceChangedAlertStory: FC<{
    onAccept?: () => void;
    onClose?: () => void;
}> = ({ onAccept = () => undefined, onClose = () => undefined }) => (
    <PerpsPriceChangedAlert
        isOpen
        kind="deposit"
        next="$98.10"
        shown="$99.83"
        onAccept={onAccept}
        onClose={onClose}
    />
);
