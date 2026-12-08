import { FC, ReactNode } from 'react';
import { cn } from '../libs/css';
import { Loader } from './Loader';

export type ToastSize = 'small' | 'medium';

export interface ToastProps {
    text: ReactNode;
    size?: ToastSize;
    loading?: boolean;
    /** A 16px glyph before the text, in the place the loader takes. */
    icon?: ReactNode;
    className?: string;
}

const SIZE: Record<ToastSize, string> = {
    small: 'rounded-small px-4 py-3',
    medium: 'rounded-[24px] px-6 py-3.5'
};

export const Toast: FC<ToastProps> = ({ text, size = 'small', loading, icon, className }) => (
    <div
        role="status"
        className={cn(
            'inline-flex max-w-[358px] items-center justify-center bg-backgroundContentTint text-center shadow-[0px_4px_8px_0px_rgba(0,0,0,0.04)]',
            loading || icon ? 'gap-2 rounded-[24px] py-3.5 pl-4 pr-6' : SIZE[size],
            className
        )}
    >
        {loading ? <Loader size="small" className="text-iconSecondary" /> : icon}
        <span className="break-words text-label2 text-textPrimary">{text}</span>
    </div>
);
