import { FC, KeyboardEvent, PointerEvent, useRef, useState } from 'react';

import { cn } from '../../../../../libs/css';

/** A tick with its number is 14px wide and 12px from the next one. */
const STEP_PX = 26;
/**
 * The leverage ruler: whole values on a strip that slides under a fixed
 * marker. The strip follows the pointer while it drags and then settles on
 * the nearest value; a press on a tick or the arrow keys slide it there. The
 * value under the marker is the one chosen.
 */
export const PerpsLeverageRuler: FC<{
    value: number;
    min: number;
    max: number;
    onChange: (value: number) => void;
    label: string;
}> = ({ value, min, max, onChange, label }) => {
    const drag = useRef<{ startX: number; startValue: number } | undefined>();
    /** Where the strip stands while it is dragged, in values; unset when it rests on `value`. */
    const [dragPosition, setDragPosition] = useState<number>();
    const clamp = (next: number) => Math.max(min, Math.min(max, Math.round(next)));
    const position = dragPosition ?? value;

    const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { startX: e.clientX, startValue: value };
    };
    const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
        if (!drag.current) return;
        const next = Math.max(
            min,
            Math.min(max, drag.current.startValue - (e.clientX - drag.current.startX) / STEP_PX)
        );
        setDragPosition(next);
        if (clamp(next) !== value) onChange(clamp(next));
    };
    const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
        const start = drag.current;
        drag.current = undefined;
        setDragPosition(undefined);
        // A press without a drag picks the tick under the pointer.
        if (start && Math.abs(e.clientX - start.startX) < 4) {
            const { left, width } = e.currentTarget.getBoundingClientRect();
            const next = clamp(start.startValue + (e.clientX - left - width / 2) / STEP_PX);
            if (next !== value) onChange(next);
        }
    };
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const next =
            e.key === 'ArrowLeft' || e.key === 'ArrowDown'
                ? value - 1
                : e.key === 'ArrowRight' || e.key === 'ArrowUp'
                ? value + 1
                : e.key === 'Home'
                ? min
                : e.key === 'End'
                ? max
                : undefined;
        if (next === undefined) return;
        e.preventDefault();
        onChange(clamp(next));
    };

    const ticks: number[] = [];
    for (let tick = min; tick <= max; tick++) ticks.push(tick);
    const centred = Math.round(position);

    return (
        <div
            role="slider"
            tabIndex={0}
            aria-label={label}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={value}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
                drag.current = undefined;
                setDragPosition(undefined);
            }}
            onKeyDown={onKeyDown}
            className={cn(
                'relative h-16 w-full cursor-ew-resize touch-none select-none outline-none',
                '[mask-image:linear-gradient(to_right,transparent,black_35%,black_65%,transparent)]'
            )}
        >
            <div
                style={{ transform: `translateX(${-position * STEP_PX}px)` }}
                className={cn(
                    'absolute inset-y-0 left-1/2',
                    dragPosition === undefined && 'transition-transform duration-200 ease-out'
                )}
            >
                {ticks.map(tick => (
                    <span
                        key={tick}
                        style={{ left: tick * STEP_PX }}
                        className="absolute bottom-0 flex w-3.5 -translate-x-1/2 flex-col items-center gap-0.5"
                    >
                        <span
                            className={cn(
                                'h-3.5 text-[10px] font-medium leading-[14px] tracking-[0.1px] text-textSecondary',
                                tick === centred && 'invisible'
                            )}
                        >
                            {tick}
                        </span>
                        <span className="h-8 w-[1.5px] rounded-full bg-iconTertiary" />
                    </span>
                ))}
            </div>
            <span className="absolute bottom-0 left-1/2 h-16 w-[3px] -translate-x-1/2 rounded-full bg-accentBlue" />
        </div>
    );
};
