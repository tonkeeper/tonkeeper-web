import { FC } from 'react';

import IcPerps28 from '../../../../icons/components/IcPerps28';

/** The Perps glyph on its tinted disc, sized like a token icon. */
export const PerpsIconBadge: FC = () => (
    <span className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full text-accentBlue">
        <span className="absolute inset-0 bg-accentBlue opacity-[0.12]" />
        <IcPerps28 className="relative size-7" />
    </span>
);
