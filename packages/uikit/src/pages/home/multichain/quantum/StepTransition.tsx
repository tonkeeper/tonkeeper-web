import { FC, PropsWithChildren, useEffect, useLayoutEffect, useRef } from 'react';

const RESIZE = { duration: 300, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' };

/**
 * Lets the modal card grow or shrink smoothly when `step` changes. The card
 * is as tall as its content, so without this it jumps to the next step's height.
 */
export const StepTransition: FC<PropsWithChildren<{ step: string }>> = ({ step, children }) => {
    const ref = useRef<HTMLDivElement>(null);
    /** The height on the screen, also in the middle of a resize. */
    const shownHeight = useRef<number | undefined>();

    useEffect(() => {
        const card = ref.current?.closest<HTMLElement>('[role="dialog"]');
        if (!card) return undefined;
        const observer = new ResizeObserver(() => {
            shownHeight.current = card.getBoundingClientRect().height;
        });
        observer.observe(card);
        return () => observer.disconnect();
    }, []);

    useLayoutEffect(() => {
        const card = ref.current?.closest<HTMLElement>('[role="dialog"]');
        const from = shownHeight.current;
        if (!card || from === undefined) return undefined;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

        card.style.height = `${from}px`;
        let animation: Animation | undefined;
        // The modal learns the height of the new footer and top bar a frame
        // later; until then the card keeps the height it had.
        let frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(() => {
                card.style.height = '';
                const to = card.getBoundingClientRect().height;
                if (to !== from) {
                    animation = card.animate(
                        [{ height: `${from}px` }, { height: `${to}px` }],
                        RESIZE
                    );
                }
            });
        });
        return () => {
            cancelAnimationFrame(frame);
            animation?.cancel();
            card.style.height = '';
        };
    }, [step]);

    return (
        <div ref={ref} className="flex flex-col">
            {children}
        </div>
    );
};
