import { FC, ReactNode } from 'react';

import { useNavigateBack } from '../../../../hooks/router/useNavigateBack';
import IcInformationCircle12 from '../../../../icons/components/IcInformationCircle12';
import { cn } from '../../../../libs/css';
import { useSkeletonMask } from '../../../../primitives';
import { BackButton } from '../../../../primitives/BackButton';

/**
 * The header of a Perps screen: back button, a centred title, an optional
 * accent caption under it that opens help, and a slot at the right edge.
 * `wide` keeps the title clear of a right slot that holds two buttons.
 */
export const PerpsScreenHeader: FC<{
    /** Where back goes when the screen was opened directly. */
    backTo: string;
    title?: string;
    /** The title's bar while the screen around it is loading. */
    titleSkeleton?: { w: number; h: number };
    caption?: { label: string; onClick?: () => void };
    right?: ReactNode;
    wide?: boolean;
}> = ({ backTo, title, titleSkeleton, caption, right, wide }) => {
    const navigateBack = useNavigateBack(backTo);
    const mask = useSkeletonMask();

    return (
        <header
            className={cn(
                'relative flex h-16 shrink-0 items-center justify-center',
                wide ? 'px-24' : 'px-16'
            )}
        >
            <BackButton
                onClick={navigateBack}
                className="absolute left-4 top-1/2 -translate-y-1/2"
            />
            {title !== undefined && (
                <div className="flex min-w-0 flex-col items-center">
                    <div
                        {...(titleSkeleton ? mask(titleSkeleton) : {})}
                        className="truncate text-h3 text-textPrimary"
                    >
                        {title}
                    </div>
                    {caption && (
                        <button
                            type="button"
                            onClick={caption.onClick}
                            className="flex cursor-pointer items-center gap-1 text-body2 text-textAccent transition-opacity duration-100 hover:opacity-80"
                        >
                            {caption.label}
                            <IcInformationCircle12 className="size-3" />
                        </button>
                    )}
                </div>
            )}
            {right}
        </header>
    );
};
