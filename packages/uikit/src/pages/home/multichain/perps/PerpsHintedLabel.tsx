import { FC } from 'react';

import { MultichainHint } from '../MultichainHint';

/** A detail row's label with an `i` that opens its hint. */
export const PerpsHintedLabel: FC<{ label: string; hint: string }> = ({ label, hint }) => (
    <span className="inline-flex items-center gap-1">
        {label}
        <span className="inline-flex whitespace-normal">
            <MultichainHint label={label} text={hint} />
        </span>
    </span>
);
