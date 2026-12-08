import { FC, ReactNode, useEffect, useRef } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';
import { useSkeletonMask } from '../../../../primitives';
import { ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';
import { MultichainDetailCell } from '../MultichainDetailCell';
import { MultichainHint } from '../MultichainHint';
import { TokenImage } from '../TokenImage';

export interface PerpsConfirmRow {
    label: string;
    /** Unset while the value is being priced: the row shows a bar in its place. */
    value?: ReactNode;
    sub?: ReactNode;
    hint?: string;
    /** Makes the row a button with a chevron. */
    onClick?: () => void;
}

/** `$540 → $1 080`: a value the action changes; the new one waits while unset. */
export const PerpsConfirmChange: FC<{ from: string; to?: string }> = ({ from, to }) => {
    const mask = useSkeletonMask(true);
    return (
        <span className="inline-flex max-w-full flex-wrap items-center justify-end gap-x-1.5">
            <span>{from}</span>
            <span className="text-textSecondary">→</span>
            {to ?? (
                <span {...mask({ w: 56, h: 16, r: 8 })} className="inline-block">
                    &nbsp;
                </span>
            )}
        </span>
    );
};

/** A loading bar in place of a confirmation value that is still on its way. */
export const PerpsPendingValue: FC = () => {
    const mask = useSkeletonMask(true);
    return (
        <span {...mask({ w: 72, h: 16, r: 8 })} className="inline-block align-middle">
            &nbsp;
        </span>
    );
};

const scrollToEnd = (element: HTMLElement | null) => {
    for (let node = element?.parentElement; node; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight) {
            const { overflowY } = getComputedStyle(node);
            if (overflowY === 'auto' || overflowY === 'scroll') {
                node.scrollTo({
                    top: node.scrollHeight,
                    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                        ? 'auto'
                        : 'smooth'
                });
                return;
            }
        }
    }
};

/**
 * The body of a Perps confirmation: the market's icon over `Confirm Action`
 * and the action's name, then its rows in one card, an error under it, and
 * the confirm control in the footer. An error that appears scrolls the sheet
 * to its end, where the footer would otherwise cover it.
 */
export const PerpsConfirmView: FC<{
    image?: string;
    /** In place of the market's image, such as a token with its network badge. */
    icon?: ReactNode;
    title: string;
    /** Follows the title in a quieter colour, such as the network of a token. */
    titleNote?: string;
    rows: PerpsConfirmRow[];
    error?: string;
    /** The confirm control (`PerpsConfirmAction`), or the settled done row. */
    action: ReactNode;
}> = ({ image, icon, title, titleNote, rows, error, action }) => {
    const { t } = useTranslation();
    const errorRef = useRef<HTMLParagraphElement>(null);
    useEffect(() => {
        if (error) scrollToEnd(errorRef.current);
    }, [error]);
    const pending = <PerpsPendingValue />;

    return (
        <div className="flex min-h-full flex-col">
            <div className="flex flex-col items-center pb-8 pt-2">
                <div className="pb-5">
                    {icon ?? (
                        <TokenImage src={image} className="size-24 bg-backgroundContentTint" />
                    )}
                </div>
                <p className="text-body1 text-textSecondary">{t('send_confirm_action')}</p>
                <p className="max-w-full px-4 text-center text-h3 text-textPrimary [overflow-wrap:anywhere]">
                    {title}
                    {titleNote && <span className="text-textTertiary"> {titleNote}</span>}
                </p>
            </div>

            <div className="rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                {rows.map((row, index) => {
                    const cell = (
                        <MultichainDetailCell
                            label={
                                row.hint ? (
                                    <span className="inline-flex items-center gap-1">
                                        {row.label}
                                        <MultichainHint label={row.label} text={row.hint} />
                                    </span>
                                ) : (
                                    row.label
                                )
                            }
                            value={
                                row.onClick ? (
                                    <span className="inline-flex items-center justify-end gap-1.5">
                                        {row.value ?? pending}
                                        <IcChevronRight16 className="size-4 shrink-0 text-iconTertiary" />
                                    </span>
                                ) : (
                                    row.value ?? pending
                                )
                            }
                            sub={row.sub}
                            last={index === rows.length - 1}
                        />
                    );
                    return row.onClick ? (
                        <button
                            key={row.label}
                            type="button"
                            onClick={row.onClick}
                            className="block w-full cursor-pointer text-left"
                        >
                            {cell}
                        </button>
                    ) : (
                        <div key={row.label}>{cell}</div>
                    );
                })}
            </div>

            {error && (
                <p
                    ref={errorRef}
                    role="alert"
                    className="px-1 pt-3 text-center text-body2 text-accentRed"
                >
                    {error}
                </p>
            )}

            <ModalFooterPortal>
                <ModalFooter>{action}</ModalFooter>
            </ModalFooterPortal>
        </div>
    );
};
