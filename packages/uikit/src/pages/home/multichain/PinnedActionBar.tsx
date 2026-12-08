import { FC, ReactNode } from 'react';

import { cn } from '../../../libs/css';

const pinnedActionButtonShape =
    'pointer-events-auto flex h-14 flex-1 cursor-pointer items-center justify-center rounded-medium px-6 text-label1 transition-colors duration-100';

export const pinnedActionButtonClass = cn(
    pinnedActionButtonShape,
    'bg-buttonPrimaryBackground text-buttonPrimaryForeground hover:bg-buttonPrimaryBackgroundHighlighted'
);

export const pinnedTertiaryActionButtonClass = cn(
    pinnedActionButtonShape,
    'bg-buttonTertiaryBackground text-buttonTertiaryForeground hover:bg-buttonTertiaryBackgroundHighlighted'
);

/**
 * A row of primary buttons pinned to the bottom of a page: fixed to the
 * viewport on mobile, sticky to the bottom of the desktop column, where
 * `mt-auto` keeps it down when the page is shorter than the column. The
 * wrapper is transparent and lets clicks through to the page around the
 * buttons; give each button `pinnedActionButtonClass` to take them back.
 */
export const PinnedActionBar: FC<{
    compact: boolean;
    /** Side padding of the button row. */
    className: string;
    children: ReactNode;
    /** Rendered inside the bar after the buttons, outside the row. */
    after?: ReactNode;
}> = ({ compact, className, children, after }) => (
    <div
        className={cn(
            compact ? 'sticky bottom-0 mt-auto' : 'fixed inset-x-0 bottom-0',
            'pointer-events-none z-10'
        )}
    >
        <div className={cn('flex w-full items-center gap-3 pt-4', className, !compact && 'pb-4')}>
            {children}
        </div>
        {/* Home-indicator clearance under the mobile bar; the desktop bar
            closes flush with the bottom edge of the column. */}
        {!compact && <div className="h-[21px]" />}
        {after}
    </div>
);
