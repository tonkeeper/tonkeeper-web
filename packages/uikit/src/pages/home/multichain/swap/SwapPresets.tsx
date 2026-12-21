import { FC } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import { SWAP_PRESET_PERCENTS } from './swap-presets-utils';

const PRESET_CLASS =
    'flex h-9 flex-1 cursor-pointer items-center justify-center rounded-full bg-buttonSecondaryBackground text-label2 text-buttonSecondaryForeground transition-colors duration-100 enabled:hover:bg-buttonSecondaryBackgroundHighlighted disabled:cursor-default disabled:opacity-50';

export const SwapPresets: FC<{
    disabled?: boolean;
    onPercent: (percent: number) => void;
    onMax: () => void;
}> = ({ disabled, onPercent, onMax }) => {
    const { t } = useTranslation();
    return (
        <div className="flex gap-2">
            {SWAP_PRESET_PERCENTS.map(percent => (
                <button
                    key={percent}
                    type="button"
                    disabled={disabled}
                    onClick={() => onPercent(percent)}
                    className={PRESET_CLASS}
                >
                    {percent}%
                </button>
            ))}
            <button type="button" disabled={disabled} onClick={onMax} className={PRESET_CLASS}>
                {t('swap_max')}
            </button>
        </div>
    );
};
