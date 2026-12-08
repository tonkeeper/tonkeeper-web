import { FC } from 'react';

import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';
import { cn } from '../../../../libs/css';

/** An accent row of a position card that opens a sheet. */
export const PerpsActionRow: FC<{ label: string; last?: boolean; onClick?: () => void }> = ({
    label,
    last,
    onClick
}) => (
    <button
        type="button"
        onClick={onClick}
        className={cn(
            'flex w-full cursor-pointer items-center justify-between gap-2 border-separatorCommon p-4 text-left text-body1 text-textAccent transition-colors duration-100 hover:bg-backgroundContentTint',
            !last && 'border-b'
        )}
    >
        {label}
        <IcChevronRight16 className="size-4 shrink-0 text-iconTertiary" />
    </button>
);
