import { FC } from 'react';

import { useSkeletonMask } from '../../../../primitives';

/**
 * A loading bar in a detail row's value column. Its box is the bar's own
 * width, so a right-aligned column ends it at the right edge.
 */
export const PerpsSkeletonValue: FC<{ w: number; h?: number; r?: number }> = ({
    w,
    h = 12,
    r = 8
}) => {
    const mask = useSkeletonMask(true);
    return (
        <span {...mask({ w, h, r })} className="inline-block align-middle">
            &nbsp;
        </span>
    );
};
