import { FC, ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { useIsFullWidthMode } from '../../../../hooks/useIsFullWidthMode';
import { useTranslation } from '../../../../hooks/translation';
import IcChevronLeft16 from '../../../../icons/components/IcChevronLeft16';
import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';
import IcClose16 from '../../../../icons/components/IcClose16';
import { cn } from '../../../../libs/css';
import { Loader } from '../../../../primitives';
import { Modal } from '../../../../primitives/Modal';
import type { PerpsStoryPage } from '../../../../state/perps/usePerpsStory';
import { PerpsSkipIntroAlert, PerpsTermsLinks } from './PerpsSkipIntroAlert';
import { PerpsTermsText } from './PerpsTermsText';

export interface PerpsIntroCarouselProps {
    isOpen: boolean;
    pages: PerpsStoryPage[];
    loading?: boolean;
    /**
     * Turns the carousel into the first-entry consent: the last page's button
     * accepts, and every way out asks to skip the intro first.
     */
    terms?: PerpsTermsLinks;
    onOpenLink?: (url: string) => void;
    onAccept?: () => void;
    /** Closes Learn Basics, or leaves the consent without accepting. */
    onClose: () => void;
    onPageView?: (index: number) => void;
    /** The consent button on the last page was tapped, before `onAccept`. */
    onButtonClick?: (index: number) => void;
    /** The skip alert was answered, or closed by a second tap on close. */
    onSkipAlertAnswer?: (outcome: 'skip' | 'continue' | 'dismiss', index: number) => void;
}

/** The story images are drawn for a phone screen, with the text area at their foot. */
const DEFAULT_IMAGE_RATIO = 780 / 1526;

/**
 * Every page's image stays mounted and only the current one is shown, so all
 * of them load when the story opens and a page turn never shows the card
 * fill while the next image loads. The fill is dark, so an image still
 * loading does not flash; a page with no image gets the blue background.
 */
const StoryImages: FC<{
    images: (string | undefined)[];
    current: number;
    onRatio: (ratio: number) => void;
}> = ({ images, current, onRatio }) => (
    <>
        {images.map((src, i) =>
            src ? (
                <img
                    key={i}
                    src={src}
                    alt=""
                    onLoad={
                        i === 0
                            ? e =>
                                  e.currentTarget.naturalHeight > 0 &&
                                  onRatio(
                                      e.currentTarget.naturalWidth / e.currentTarget.naturalHeight
                                  )
                            : undefined
                    }
                    className={cn(
                        'absolute inset-0 size-full object-cover',
                        i !== current && 'invisible'
                    )}
                />
            ) : (
                <div
                    key={i}
                    className={cn('absolute inset-0 bg-accentBlue', i !== current && 'invisible')}
                />
            )
        )}
    </>
);

const ArrowButton: FC<{
    label: string;
    hidden: boolean;
    onClick: () => void;
    children: ReactNode;
}> = ({ label, hidden, onClick, children }) => (
    <button
        type="button"
        aria-label={label}
        disabled={hidden}
        onClick={onClick}
        className={cn(
            'flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-buttonTertiaryBackground text-textPrimary transition-colors duration-100 hover:bg-buttonTertiaryBackgroundHighlighted',
            hidden && 'invisible'
        )}
    >
        {children}
    </button>
);

const ProgressBar: FC<{ count: number; index: number }> = ({ count, index }) => (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex gap-1 p-4">
        {Array.from({ length: count }, (_, i) => (
            <span
                key={i}
                className={cn(
                    'h-1 min-w-px flex-1 rounded-[2px] bg-constantWhite',
                    i > index && 'opacity-[0.24]'
                )}
            />
        ))}
    </div>
);

/**
 * The Perps story as a paged carousel in a modal: a tap on the right half
 * or → goes forward, the left half or ← goes back. Full screen on mobile; on
 * desktop a card in the image's proportions with arrows on both sides.
 */
export const PerpsIntroCarousel: FC<PerpsIntroCarouselProps> = ({
    isOpen,
    pages,
    loading,
    terms,
    onOpenLink = () => {},
    onAccept,
    onClose,
    onPageView,
    onButtonClick,
    onSkipAlertAnswer
}) => {
    const { t } = useTranslation();
    const isFullWidth = useIsFullWidthMode();
    const [index, setIndex] = useState(0);
    const [askSkip, setAskSkip] = useState(false);
    const [imageRatio, setImageRatio] = useState(DEFAULT_IMAGE_RATIO);
    const page = pages[Math.min(index, pages.length - 1)];
    const isLast = index >= pages.length - 1;
    const consent = terms !== undefined;

    const hasPage = page !== undefined;
    const onPageViewRef = useRef(onPageView);
    onPageViewRef.current = onPageView;
    useEffect(() => {
        if (hasPage) onPageViewRef.current?.(index);
    }, [index, hasPage]);

    const step = useCallback(
        (delta: number) =>
            setIndex(current => Math.max(0, Math.min(pages.length - 1, current + delta))),
        [pages.length]
    );
    const requestClose = () => {
        if (!consent) {
            onClose();
            return;
        }
        if (askSkip) onSkipAlertAnswer?.('dismiss', index);
        setAskSkip(!askSkip);
    };

    // The modal card stops the keys pressed inside it, so arrows are read on the
    // document while nothing in the card has focus and on the card once a
    // control in it has.
    const onArrow = useCallback(
        (event: { key: string }) => {
            if (event.key === 'ArrowRight') step(1);
            if (event.key === 'ArrowLeft') step(-1);
        },
        [step]
    );
    useEffect(() => {
        if (!isOpen || askSkip) return undefined;
        document.addEventListener('keydown', onArrow);
        return () => document.removeEventListener('keydown', onArrow);
    }, [isOpen, askSkip, onArrow]);

    // On desktop the arrows outside the card carry the labels, so the tap
    // halves stay out of the accessibility tree there.
    const tapZoneA11y = isFullWidth ? { 'aria-hidden': true, tabIndex: -1 } : {};

    const card = (
        <div
            onKeyDown={askSkip || isFullWidth ? undefined : onArrow}
            style={isFullWidth ? { aspectRatio: imageRatio } : undefined}
            className={cn(
                'relative flex flex-col overflow-hidden bg-constantBlack text-constantWhite',
                isFullWidth
                    ? 'h-[min(900px,calc(var(--app-height)-32px))] rounded-large'
                    : 'h-full flex-1'
            )}
        >
            {loading || !page ? (
                <div className="flex flex-1 items-center justify-center">
                    <Loader />
                </div>
            ) : (
                <>
                    <StoryImages
                        images={pages.map(p => p.image)}
                        current={index}
                        onRatio={setImageRatio}
                    />
                    <button
                        type="button"
                        aria-label={t('perps_intro_previous')}
                        disabled={index === 0}
                        onClick={() => step(-1)}
                        {...tapZoneA11y}
                        className="absolute inset-y-0 left-0 w-1/2 cursor-pointer disabled:cursor-default"
                    />
                    <button
                        type="button"
                        aria-label={t('perps_intro_next')}
                        disabled={isLast}
                        onClick={() => step(1)}
                        {...tapZoneA11y}
                        className="absolute inset-y-0 right-0 w-1/2 cursor-pointer disabled:cursor-default"
                    />
                    <ProgressBar count={pages.length} index={index} />
                    <div className="pointer-events-none absolute bottom-0 left-0 flex w-full flex-col items-start px-8 py-7">
                        <div className="flex w-full flex-col gap-3 text-balance">
                            <h2 className="text-h1">{page.title}</h2>
                            <p className="text-body1">{page.description}</p>
                        </div>
                        {consent && isLast && page.button && (
                            <div className="pointer-events-auto flex flex-col items-start gap-3 pt-4">
                                <button
                                    type="button"
                                    onClick={() => {
                                        onButtonClick?.(index);
                                        onAccept?.();
                                    }}
                                    className="flex h-12 cursor-pointer items-center justify-center rounded-full bg-constantWhite px-5 text-label1 text-constantBlack transition-opacity duration-100 hover:opacity-90"
                                >
                                    {page.button}
                                </button>
                                <PerpsTermsText
                                    className="text-body2"
                                    linkClassName="!text-body2 !text-constantWhite underline"
                                    text={t('perps_consent_caption', {
                                        lighterUrl: terms.lighterUrl,
                                        keeperUrl: terms.keeperUrl
                                    })}
                                    onOpen={onOpenLink}
                                />
                            </div>
                        )}
                    </div>
                </>
            )}
            <button
                type="button"
                aria-label={t('close')}
                onClick={requestClose}
                className="absolute right-2 top-7 z-10 flex cursor-pointer p-2"
            >
                <span className="flex size-8 items-center justify-center rounded-full bg-constantWhite text-constantBlack transition-opacity duration-100 hover:opacity-90">
                    <IcClose16 className="size-4" />
                </span>
            </button>
            {consent && askSkip && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-backgroundOverlayStrong p-4">
                    <PerpsSkipIntroAlert
                        terms={terms}
                        onOpenLink={onOpenLink}
                        onSkip={() => {
                            onSkipAlertAnswer?.('skip', index);
                            onClose();
                        }}
                        onContinue={() => {
                            onSkipAlertAnswer?.('continue', index);
                            setAskSkip(false);
                            onAccept?.();
                        }}
                    />
                </div>
            )}
        </div>
    );

    if (!isFullWidth) {
        return (
            <Modal isOpen={isOpen} onClose={requestClose} bare>
                {card}
            </Modal>
        );
    }

    const showArrows = !loading && page !== undefined && !askSkip;
    return (
        <Modal
            isOpen={isOpen}
            onClose={requestClose}
            bare
            className="!h-auto !w-auto !max-w-none !overflow-visible !rounded-none !bg-transparent"
        >
            <div onKeyDown={askSkip ? undefined : onArrow} className="flex items-center gap-6">
                <ArrowButton
                    label={t('perps_intro_previous')}
                    hidden={!showArrows || index === 0}
                    onClick={() => step(-1)}
                >
                    <IcChevronLeft16 className="size-4" />
                </ArrowButton>
                {card}
                <ArrowButton
                    label={t('perps_intro_next')}
                    hidden={!showArrows || isLast}
                    onClick={() => step(1)}
                >
                    <IcChevronRight16 className="size-4" />
                </ArrowButton>
            </div>
        </Modal>
    );
};
