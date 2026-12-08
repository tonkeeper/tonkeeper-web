import { MouseEvent, PointerEvent, useCallback, useEffect, useRef } from 'react';

/** As iOS: a touch held this long without moving shows the crosshair. */
const LONG_PRESS_MS = 300;
const TOUCH_SLOP = 8;
const MOUSE_SLOP = 3;

interface Gesture {
    pointerId: number;
    touch: boolean;
    startX: number;
    startY: number;
    lastX: number;
    /** The finger's last height in the chart, for a touch. */
    lastY: number;
    mode: 'pending' | 'pan' | 'scrub';
    /** Pixels dragged that have not made a whole bar yet. */
    carry: number;
    timer?: ReturnType<typeof setTimeout>;
}

/**
 * The chart's pointer handling, as on iOS: a horizontal drag moves the chart
 * by whole bars (`onPanBy`, positive towards older bars), a touch held still
 * shows the crosshair until the finger lifts, and a mouse shows it on hover.
 * A horizontal wheel or trackpad scroll moves the chart too. A press that
 * dragged or scrubbed does not count as a click.
 */
export const usePerpsChartGestures = ({
    barWidth,
    onHover,
    onPanBy
}: {
    /** Pixels per bar. */
    barWidth: number;
    /**
     * The pointer's x in the chart, `null` when the crosshair should go. A
     * touch also gives the finger's height, so what shows can keep clear of it.
     */
    onHover: (x: number | null, fingerY?: number) => void;
    onPanBy?: (bars: number) => void;
}) => {
    const ref = useRef<HTMLDivElement>(null);
    const gesture = useRef<Gesture>();
    const suppressClick = useRef(false);
    const latest = useRef({ barWidth, onHover, onPanBy });
    latest.current = { barWidth, onHover, onPanBy };

    const localX = (event: { clientX: number }) =>
        event.clientX - (ref.current?.getBoundingClientRect().left ?? 0);
    const localY = (event: { clientY: number }) =>
        event.clientY - (ref.current?.getBoundingClientRect().top ?? 0);

    const panBy = (current: Gesture, x: number) => {
        const { barWidth: width, onPanBy: pan } = latest.current;
        current.carry += x - current.lastX;
        current.lastX = x;
        const bars = Math.trunc(current.carry / width);
        if (bars !== 0) {
            current.carry -= bars * width;
            pan?.(bars);
        }
    };

    const end = useCallback(() => {
        const current = gesture.current;
        if (!current) return;
        clearTimeout(current.timer);
        if (current.mode !== 'pending') suppressClick.current = true;
        if (current.touch || current.mode !== 'pending') latest.current.onHover(null);
        gesture.current = undefined;
    }, []);

    const onPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        const touch = event.pointerType !== 'mouse';
        const x = localX(event);
        const current: Gesture = {
            pointerId: event.pointerId,
            touch,
            startX: x,
            startY: event.clientY,
            lastX: x,
            lastY: localY(event),
            mode: 'pending',
            carry: 0
        };
        suppressClick.current = false;
        if (touch) {
            current.timer = setTimeout(() => {
                if (gesture.current !== current || current.mode !== 'pending') return;
                current.mode = 'scrub';
                latest.current.onHover(current.lastX, current.lastY);
            }, LONG_PRESS_MS);
        }
        gesture.current = current;
    }, []);

    const onPointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
        const x = localX(event);
        const current = gesture.current;
        if (!current || current.pointerId !== event.pointerId) {
            if (event.pointerType === 'mouse') latest.current.onHover(x);
            return;
        }
        if (current.mode === 'scrub') {
            current.lastX = x;
            current.lastY = localY(event);
            latest.current.onHover(x, current.lastY);
            return;
        }
        if (current.mode === 'pan') {
            panBy(current, x);
            return;
        }
        const dx = x - current.startX;
        const dy = event.clientY - current.startY;
        const slop = current.touch ? TOUCH_SLOP : MOUSE_SLOP;
        if (Math.abs(dx) > slop && Math.abs(dx) >= Math.abs(dy) && latest.current.onPanBy) {
            clearTimeout(current.timer);
            current.mode = 'pan';
            latest.current.onHover(null);
            event.currentTarget.setPointerCapture(event.pointerId);
            panBy(current, x);
        } else if (current.touch && Math.abs(dy) > slop) {
            // The page scrolls; the browser takes the touch over.
            clearTimeout(current.timer);
            gesture.current = undefined;
        } else {
            current.lastX = x;
            current.lastY = localY(event);
            if (!current.touch) latest.current.onHover(x);
        }
    }, []);

    const onPointerLeave = useCallback((event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType === 'mouse' && gesture.current?.mode !== 'pan') {
            latest.current.onHover(null);
        }
    }, []);

    const onClickCapture = useCallback((event: MouseEvent<HTMLDivElement>) => {
        if (!suppressClick.current) return;
        suppressClick.current = false;
        event.stopPropagation();
    }, []);

    const onContextMenu = useCallback((event: MouseEvent<HTMLDivElement>) => {
        // A held touch is the crosshair, not the browser's menu.
        if (gesture.current?.touch) event.preventDefault();
    }, []);

    useEffect(() => {
        const element = ref.current;
        if (!element) return;
        let carry = 0;
        const onWheel = (event: WheelEvent) => {
            const { barWidth: width, onPanBy: pan } = latest.current;
            if (!pan || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
            event.preventDefault();
            carry -= event.deltaX;
            const bars = Math.trunc(carry / width);
            if (bars !== 0) {
                carry -= bars * width;
                pan(bars);
            }
        };
        // Not passive: a horizontal scroll moves the chart instead of the page.
        element.addEventListener('wheel', onWheel, { passive: false });
        return () => element.removeEventListener('wheel', onWheel);
    }, []);

    useEffect(() => () => clearTimeout(gesture.current?.timer), []);

    return {
        ref,
        handlers: {
            onPointerDown,
            onPointerMove,
            onPointerUp: end,
            onPointerCancel: end,
            onPointerLeave,
            onClickCapture,
            onContextMenu
        }
    };
};
