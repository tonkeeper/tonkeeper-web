import { FC, useState } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import IcChevronRight12 from '../../../../icons/components/IcChevronRight12';
import IcCloseSmall16 from '../../../../icons/components/IcCloseSmall16';
import { cn } from '../../../../libs/css';
import {
    useCloseQuantumBanner,
    useIsQuantumBannerVisible
} from '../../../../state/quantumReadiness';
import { QuantumReadinessGlow } from './QuantumReadinessGlow';
import { QuantumReadinessSheet } from './QuantumReadinessSheet';
import keyImage from './assets/quantum-key.png';

/**
 * Home promo for the TEP-911 backup. Shows while any wallet is not ready;
 * the close button hides it for good, and the settings row stays the way in.
 */
export const QuantumReadinessBanner: FC<{ className?: string }> = ({ className }) => {
    const { t } = useTranslation();
    const visible = useIsQuantumBannerVisible();
    const { mutate: close } = useCloseQuantumBanner();
    const [sheetOpen, setSheetOpen] = useState(false);

    return (
        <>
            {visible && (
                <div
                    className={cn(
                        'relative flex w-full shrink-0 overflow-hidden rounded-large border border-buttonTertiaryBackground bg-backgroundPage',
                        className
                    )}
                >
                    <button
                        type="button"
                        className="peer flex min-w-0 flex-1 cursor-pointer items-start text-left transition-colors duration-100 hover:bg-backgroundContentTint"
                        onClick={() => setSheetOpen(true)}
                    >
                        <div className="flex min-w-0 flex-1 flex-col gap-1 py-3.5 pl-4 pr-2">
                            <div className="text-label2 text-textPrimary">
                                {t('quantum_readiness_banner_title')}
                            </div>
                            <div className="flex items-center text-body3 text-textPrimary opacity-[0.64]">
                                <span>{t('quantum_readiness_banner_action')}</span>
                                <IcChevronRight12 className="ml-0.5 size-3 shrink-0" />
                            </div>
                        </div>
                        <div className="relative h-[90px] w-[134px] shrink-0">
                            <img
                                src={keyImage}
                                alt=""
                                className="pointer-events-none absolute left-1/2 top-1/2 size-[90px] -translate-x-1/2 -translate-y-1/2 object-cover"
                            />
                            <div className="pointer-events-none absolute left-[calc(50%+51.09px)] top-[17.82px] flex h-[215.18px] w-[233.055px] -translate-x-1/2 items-center justify-center">
                                <div className="flex-none rotate-[-123.38deg]">
                                    <div className="relative h-[193.163px] w-[130.421px]">
                                        <QuantumReadinessGlow className="absolute inset-[-25.88%_-38.34%] block size-full" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </button>
                    <button
                        type="button"
                        aria-label={t('close')}
                        onClick={() => close()}
                        className="absolute right-2.5 top-2.5 flex cursor-pointer items-start rounded-2xl bg-backgroundContent p-1 text-iconSecondary backdrop-blur-[48px] transition-colors duration-100 hover:text-iconPrimary"
                    >
                        <IcCloseSmall16 className="size-4" />
                    </button>
                </div>
            )}
            <QuantumReadinessSheet
                isOpen={sheetOpen}
                onClose={() => setSheetOpen(false)}
                startsWithPromo
            />
        </>
    );
};
