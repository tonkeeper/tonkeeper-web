import { FC } from 'react';

import IcDonemarkOutline28 from '../../../../icons/components/IcDonemarkOutline28';
import { cn } from '../../../../libs/css';
import { Loader } from '../../../../primitives';
import { Modal } from '../../../../primitives/Modal';

export interface PerpsFundingStep {
    label: string;
    state: 'done' | 'active' | 'pending';
}

/** The steps of a deposit or a withdrawal that is on its way, with the one running marked. */
export const PerpsFundingStepsSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    title: string;
    steps: readonly PerpsFundingStep[];
    help: string;
}> = ({ isOpen, onClose, title, steps, help }) => (
    <Modal isOpen={isOpen} onClose={onClose} topBarTitle={title} variant="alert">
        <div className="flex flex-col pb-4">
            <ul className="flex flex-col rounded-medium bg-backgroundContent">
                {steps.map(step => (
                    <li key={step.label} className="flex min-h-[56px] items-center gap-3 px-4">
                        <span className="flex size-7 shrink-0 items-center justify-center">
                            {step.state === 'done' ? (
                                <IcDonemarkOutline28 className="size-7 text-accentGreen" />
                            ) : step.state === 'active' ? (
                                <Loader size="small" />
                            ) : (
                                <span className="size-2 rounded-full bg-iconTertiary" />
                            )}
                        </span>
                        <span
                            className={cn(
                                'text-label1',
                                step.state === 'pending' ? 'text-textSecondary' : 'text-textPrimary'
                            )}
                        >
                            {step.label}
                        </span>
                    </li>
                ))}
            </ul>
            <p className="px-4 pt-3 text-center text-body2 text-textSecondary">{help}</p>
        </div>
    </Modal>
);
