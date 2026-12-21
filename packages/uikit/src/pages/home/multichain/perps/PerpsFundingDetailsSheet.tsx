import { FC, ReactNode } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import { Button } from '../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';
import { MultichainDetailCell } from '../MultichainDetailCell';
import { MultichainHint } from '../MultichainHint';

export interface PerpsFundingDetailRow {
    label: string;
    value: ReactNode;
    sub?: string;
    /** Explains the row; shown behind an info mark by the label. */
    hint?: string;
}

/**
 * The details sheet a funding form opens from its fee line: the rows of the
 * quote, the notes under them and the same pay button as the form.
 */
export const PerpsFundingDetailsSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    title: string;
    rows: readonly PerpsFundingDetailRow[];
    notes?: readonly string[];
    action: { label: string; disabled?: boolean; onClick: () => void };
}> = ({ isOpen, onClose, title, rows, notes = [], action }) => {
    const { t } = useTranslation();
    return (
        <Modal isOpen={isOpen} onClose={onClose} topBarTitle={title} variant="alert">
            <div className="flex flex-col pb-4">
                <div className="overflow-hidden rounded-medium bg-backgroundContent">
                    {rows.map((row, index) => (
                        <MultichainDetailCell
                            key={row.label}
                            label={
                                row.hint ? (
                                    <span className="inline-flex items-center gap-1">
                                        {row.label}
                                        <span className="inline-flex whitespace-pre-line">
                                            <MultichainHint label={row.label} text={row.hint} />
                                        </span>
                                    </span>
                                ) : (
                                    row.label
                                )
                            }
                            value={row.value}
                            sub={row.sub}
                            last={index === rows.length - 1}
                        />
                    ))}
                </div>
                {notes.map(note => (
                    <p key={note} className="px-4 pt-3 text-center text-body2 text-textSecondary">
                        {note}
                    </p>
                ))}
                <p className="px-4 pt-3 text-center text-body2 text-textSecondary">
                    {t('perps_form_no_keeper_fee')}
                </p>
            </div>
            <ModalFooterPortal>
                <ModalFooter>
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        disabled={action.disabled}
                        onClick={action.onClick}
                    >
                        {action.label}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
