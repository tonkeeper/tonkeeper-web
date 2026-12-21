import { FC } from 'react';

import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';
import { Loader } from '../../../../primitives';

/**
 * A funding on its way, under the Perps balance: what is moving and, when
 * known, how long it takes. It opens the steps sheet.
 */
export const PerpsFundingStrip: FC<{
    title: string;
    /** For example `≈ 2 min`. */
    duration?: string;
    onClick: () => void;
}> = ({ title, duration, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        className="mx-4 mb-4 flex w-[calc(100%-2rem)] cursor-pointer items-center gap-2 rounded-medium bg-backgroundContentTint px-4 py-4 text-left transition-opacity duration-100 hover:opacity-80"
    >
        <Loader size="small" />
        <span className="min-w-0 flex-1 truncate text-label2 text-textPrimary">{title}</span>
        {duration && <span className="shrink-0 text-body2 text-textSecondary">{duration}</span>}
        <IcChevronRight16 className="size-4 shrink-0 text-iconTertiary" />
    </button>
);
