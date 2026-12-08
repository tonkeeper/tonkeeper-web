import { FC, ReactNode } from 'react';

import { cn } from '../../../../libs/css';
import { Loader } from '../../../../primitives';

export interface HistoryRowCell {
    content: ReactNode;
    className?: string;
}

/**
 * The history row's frame: the leading icon circle, then the left and right
 * text columns laid out line by line, then anything under them.
 */
export const MultichainHistoryRowShell: FC<{
    icon: ReactNode;
    isPending: boolean;
    leftLines: HistoryRowCell[];
    rightLines: HistoryRowCell[];
    onClick?: () => void;
    grouped?: boolean;
    children?: ReactNode;
}> = ({ icon, isPending, leftLines, rightLines, onClick, grouped = false, children }) => {
    const lineCount = Math.max(leftLines.length, rightLines.length);

    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'flex w-full items-start bg-backgroundContent text-left',
                !grouped && 'rounded-medium',
                // The overlay token, not the tint: the leading icon circle is
                // tint-filled and would vanish into a tint-filled row.
                onClick &&
                    'cursor-pointer transition-colors duration-100 hover:bg-backgroundHighlighted'
            )}
        >
            <div className="flex items-center py-4 pl-4">
                <div className="relative size-11">
                    <div className="flex size-11 items-center justify-center overflow-hidden rounded-full bg-backgroundContentTint text-iconSecondary">
                        {icon}
                    </div>
                    {isPending && (
                        <Loader
                            size="xSmall"
                            className="absolute -left-0.5 -top-0.5 rounded-full text-iconSecondary ring-2 ring-backgroundContent"
                        />
                    )}
                </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col p-4">
                {Array.from({ length: lineCount }).map((_, i) => (
                    <div key={i} className="flex items-start justify-between gap-4">
                        <span className={cn('min-w-0 flex-1 truncate', leftLines[i]?.className)}>
                            {leftLines[i]?.content}
                        </span>
                        <span
                            className={cn(
                                'shrink-0 whitespace-nowrap text-right',
                                rightLines[i]?.className
                            )}
                        >
                            {rightLines[i]?.content}
                        </span>
                    </div>
                ))}
                {children}
            </div>
        </button>
    );
};
