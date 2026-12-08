import { FC, ReactNode } from 'react';

import { cn } from '../../../../libs/css';

/**
 * The small caps tag of the Perps cards: grey for a leverage, tinted green
 * or red for a side.
 */
export const PerpsTag: FC<{ children: ReactNode; tone?: 'up' | 'down' }> = ({ children, tone }) => (
    <span
        className={cn(
            'relative shrink-0 overflow-hidden whitespace-nowrap rounded px-1 pb-[1.5px] pt-[0.5px] text-[10px] font-medium uppercase leading-[14px] tracking-[0.1px]',
            tone === 'up' && 'text-accentGreen',
            tone === 'down' && 'text-accentRed',
            !tone && 'bg-backgroundContentTint text-textSecondary'
        )}
    >
        {tone && <span className="absolute inset-0 bg-current opacity-[0.16]" />}
        <span className="relative">{children}</span>
    </span>
);
