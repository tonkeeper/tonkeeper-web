import { FC, ReactNode } from 'react';

import { Button } from '../../../../primitives';
import { ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';

/** Full-view alert of the swap modal: a glyph, a message, one primary and one secondary action. */
export const SwapAlert: FC<{
    icon: ReactNode;
    title: string;
    body: string;
    primaryLabel: string;
    secondaryLabel: string;
    primaryLoading?: boolean;
    primaryDisabled?: boolean;
    secondaryDisabled?: boolean;
    onPrimary: () => void;
    onSecondary: () => void;
}> = ({
    icon,
    title,
    body,
    primaryLabel,
    secondaryLabel,
    primaryLoading,
    primaryDisabled,
    secondaryDisabled,
    onPrimary,
    onSecondary
}) => (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
        {icon}
        <h2 className="text-h2 text-textPrimary">{title}</h2>
        <p className="mt-2 max-w-[360px] text-body1 text-textSecondary">{body}</p>
        <ModalFooterPortal>
            <ModalFooter>
                <Button
                    variant="primaryBlue"
                    size="large"
                    fullWidth
                    loading={primaryLoading}
                    disabled={primaryDisabled}
                    onClick={onPrimary}
                >
                    {primaryLabel}
                </Button>
                <Button
                    variant="secondary"
                    size="large"
                    fullWidth
                    disabled={secondaryDisabled}
                    onClick={onSecondary}
                >
                    {secondaryLabel}
                </Button>
            </ModalFooter>
        </ModalFooterPortal>
    </div>
);
