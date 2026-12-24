import { FC, ReactNode } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';
import IcArrowDown16 from '../../../../icons/components/IcArrowDown16';
import { cn } from '../../../../libs/css';
import { Button, Loader } from '../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';

export const PERPS_FUNDING_SHARES = [0.25, 0.5, 0.75] as const;

/** One of the two fields of a funding form: the label, the amount row and the line under it. */
export const PerpsFundingField: FC<{ label: string; children: ReactNode; footer?: ReactNode }> = ({
    label,
    children,
    footer
}) => (
    <div className="flex min-h-[124px] flex-col overflow-hidden rounded-medium bg-backgroundContent px-4 pb-4 pt-3">
        <span className="pb-1 text-body2 text-textSecondary">{label}</span>
        <div className="flex min-h-12 w-full items-center gap-2 pb-1.5">{children}</div>
        {footer && (
            <div className="flex min-h-6 items-center justify-between gap-2 pt-1 text-body2 text-textSecondary">
                {footer}
            </div>
        )}
    </div>
);

export type PerpsFundingFeeLine =
    | { kind: 'hidden' }
    | { kind: 'loading' }
    | { kind: 'ready'; text: string }
    | { kind: 'message'; text: string; tone?: 'error' };

/**
 * The one screen of a deposit or a withdrawal: the field money leaves from,
 * the field it arrives in, the share presets, the fee line that opens the
 * details with its note, and the pay button. Every value is a prop.
 */
export const PerpsFundingForm: FC<{
    isOpen: boolean;
    onClose: () => void;
    title: string;
    from: ReactNode;
    to: ReactNode;
    fee: PerpsFundingFeeLine;
    onFeeClick?: () => void;
    /** What pays the network fee, with its picker; shown under the fee line while it is. */
    feeMethod?: ReactNode;
    /** Shown under the fee line, only while the fee line is. */
    note?: string;
    presets: {
        activeShare?: number;
        isMax: boolean;
        disabled?: boolean;
        onShare: (share: number) => void;
        onMax: () => void;
    };
    error?: string;
    /** The settled success row, in place of the button. */
    done?: ReactNode;
    action: { label: string; disabled?: boolean; loading?: boolean; onClick: () => void };
}> = ({
    isOpen,
    onClose,
    title,
    from,
    to,
    fee,
    onFeeClick,
    feeMethod,
    note,
    presets,
    error,
    done,
    action
}) => {
    const { t } = useTranslation();

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            topBarTitle={title}
            variant="content"
            mobileHeight="full"
        >
            <div className="flex flex-col pb-4">
                <div className="flex flex-col">
                    {from}
                    <div className="relative h-2">
                        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-backgroundPage text-iconSecondary">
                            <IcArrowDown16 className="size-4" />
                        </div>
                    </div>
                    {to}
                </div>

                <div className="mt-3 flex items-center gap-2">
                    {PERPS_FUNDING_SHARES.map(share => (
                        <Button
                            key={share}
                            variant={presets.activeShare === share ? 'primaryBlue' : 'secondary'}
                            size="small"
                            className="flex-1"
                            disabled={presets.disabled}
                            onClick={() => presets.onShare(share)}
                        >
                            {`${share * 100}%`}
                        </Button>
                    ))}
                    <Button
                        variant={presets.isMax ? 'primaryBlue' : 'secondary'}
                        size="small"
                        className="flex-1"
                        disabled={presets.disabled}
                        onClick={presets.onMax}
                    >
                        {t('staking_max')}
                    </Button>
                </div>

                <div
                    className={cn(
                        'flex items-center justify-center px-4 text-body2',
                        fee.kind !== 'hidden' && 'min-h-[44px]'
                    )}
                >
                    {fee.kind === 'loading' ? (
                        <span className="flex items-center gap-1 text-textSecondary">
                            <Loader size="small" />
                            {t('multichain_swap_quote_fetching')}
                        </span>
                    ) : fee.kind === 'message' ? (
                        <span
                            className={cn(
                                'text-center',
                                fee.tone === 'error' ? 'text-accentRed' : 'text-textSecondary'
                            )}
                        >
                            {fee.text}
                        </span>
                    ) : fee.kind === 'ready' ? (
                        <button
                            type="button"
                            onClick={onFeeClick}
                            className="flex cursor-pointer items-center gap-1 text-label2 text-textSecondary transition-opacity duration-100 hover:opacity-80"
                        >
                            {fee.text}
                            <IcChevronRight16 className="size-4 shrink-0" />
                        </button>
                    ) : null}
                </div>

                {feeMethod && fee.kind !== 'hidden' && (
                    <div className="flex justify-center px-4">{feeMethod}</div>
                )}

                {note && fee.kind !== 'hidden' && (
                    <p className="px-4 text-center text-body2 text-textSecondary">{note}</p>
                )}
            </div>

            <ModalFooterPortal>
                <ModalFooter>
                    {error && <p className="pb-3 text-center text-body2 text-accentRed">{error}</p>}
                    {done ?? (
                        <Button
                            variant="primaryBlue"
                            size="large"
                            fullWidth
                            disabled={action.disabled}
                            loading={action.loading}
                            onClick={action.onClick}
                        >
                            {action.label}
                        </Button>
                    )}
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
