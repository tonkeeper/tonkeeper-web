import { FC, ReactNode } from 'react';

import { cn } from '../../../../libs/css';

/**
 * One choice of a Perps sheet: an icon, a title over its description, and
 * whatever marks the row on the right (a check mark, a chevron).
 */
export const PerpsSheetRow: FC<{
    icon: ReactNode;
    title: string;
    description: string;
    accessory?: ReactNode;
    last?: boolean;
    onClick: () => void;
    role?: 'radio';
    checked?: boolean;
}> = ({ icon, title, description, accessory, last, onClick, role, checked }) => (
    <button
        type="button"
        role={role}
        aria-checked={role ? checked : undefined}
        onClick={onClick}
        className="flex w-full cursor-pointer items-center bg-backgroundContent text-left transition-colors duration-100 hover:bg-backgroundContentTint"
    >
        <span className="shrink-0 py-3.5 pl-4 text-accentBlue">{icon}</span>
        <span
            className={cn(
                'flex min-w-0 flex-1 items-center border-separatorCommon',
                !last && 'border-b-[0.5px]'
            )}
        >
            <span className="flex min-w-0 flex-1 flex-col py-4 pl-4 pr-0.5">
                <span className="text-label1 text-textPrimary">{title}</span>
                <span className="text-body2 text-textSecondary">{description}</span>
            </span>
            <span className="flex shrink-0 items-center py-3.5 pr-4">{accessory}</span>
        </span>
    </button>
);
