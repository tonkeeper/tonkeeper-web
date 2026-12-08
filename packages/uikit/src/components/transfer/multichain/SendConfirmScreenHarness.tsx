import { FC } from 'react';

import { Button } from '../../../primitives';
import { ShellSend, useFrozenWhileSending } from './SendConfirmShell';

/** Stable stand-in for the confirm screen's action slot in component tests. */
export const ConfirmButtonStub: FC<{ disabled?: boolean }> = ({ disabled }) => (
    <Button variant="primaryBlue" size="large" fullWidth disabled={disabled}>
        Confirm
    </Button>
);

export const FrozenFeeHarness: FC<{ fee: string; send: ShellSend }> = ({ fee, send }) => (
    <div>{useFrozenWhileSending(fee, send)}</div>
);
