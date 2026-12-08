import { FC, ReactNode } from 'react';

import IcChevronRight16 from '../../../../../icons/components/IcChevronRight16';
import IcMinus16 from '../../../../../icons/components/IcMinus16';
import IcPlus16 from '../../../../../icons/components/IcPlus16';
import { Modal } from '../../../../../primitives/Modal';
import { PerpsSheetRow } from '../PerpsSheetRow';

export type PerpsSizeChangeDirection = 'add' | 'reduce';

const Disc: FC<{ children: ReactNode }> = ({ children }) => (
    <span className="m-0.5 flex size-6 items-center justify-center rounded-full bg-accentBlue text-constantWhite">
        {children}
    </span>
);

const chevron = <IcChevronRight16 className="size-4 text-iconTertiary" />;

interface Choice {
    title: string;
    description: string;
}

/** A sheet with two ways to change a position: one adds, the other reduces. */
export const PerpsAddReduceSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    title: string;
    add: Choice;
    reduce: Choice;
    onSelect: (direction: PerpsSizeChangeDirection) => void;
}> = ({ isOpen, onClose, title, add, reduce, onSelect }) => (
    <Modal isOpen={isOpen} onClose={onClose} topBarTitle={title} variant="content">
        <div className="mb-4 overflow-hidden rounded-medium">
            <PerpsSheetRow
                icon={
                    <Disc>
                        <IcPlus16 className="size-4" />
                    </Disc>
                }
                title={add.title}
                description={add.description}
                accessory={chevron}
                onClick={() => onSelect('add')}
            />
            <PerpsSheetRow
                icon={
                    <Disc>
                        <IcMinus16 className="size-4" />
                    </Disc>
                }
                title={reduce.title}
                description={reduce.description}
                accessory={chevron}
                onClick={() => onSelect('reduce')}
                last
            />
        </div>
    </Modal>
);
