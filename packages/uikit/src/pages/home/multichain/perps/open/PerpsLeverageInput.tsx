import { ChangeEvent, FC, KeyboardEvent, useState } from 'react';

const LEVERAGE_SUFFIX = 'x';

/**
 * The chosen leverage, typed in as a whole number. A value above the maximum
 * becomes the maximum as it is typed; one below 1 or an empty field goes back
 * to the last valid value when the field loses focus.
 */
export const PerpsLeverageInput: FC<{
    value: number;
    min: number;
    max: number;
    onChange: (value: number) => void;
    label: string;
}> = ({ value, min, max, onChange, label }) => {
    const [draft, setDraft] = useState<string>();
    const text = draft ?? String(value);

    const onInput = (e: ChangeEvent<HTMLInputElement>) => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, String(max).length);
        const next = Number(digits);
        if (digits && next > max) {
            setDraft(String(max));
            onChange(max);
            return;
        }
        setDraft(digits);
        if (digits && next >= min) onChange(next);
    };
    const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') e.currentTarget.blur();
    };

    return (
        <label className="flex cursor-text items-baseline text-num1 text-textPrimary">
            <span className="inline-grid">
                <span className="invisible col-start-1 row-start-1 whitespace-pre">
                    {text || ' '}
                </span>
                <input
                    aria-label={label}
                    inputMode="numeric"
                    // The browser's default width would stretch the grid; the hidden copy sizes it.
                    size={1}
                    value={text}
                    onChange={onInput}
                    onFocus={e => {
                        setDraft(String(value));
                        e.currentTarget.select();
                    }}
                    onBlur={() => setDraft(undefined)}
                    onKeyDown={onKeyDown}
                    className="col-start-1 row-start-1 w-full min-w-0 border-none bg-transparent p-0 text-right text-num1 text-textPrimary caret-accentBlue outline-none"
                />
            </span>
            <span>{LEVERAGE_SUFFIX}</span>
        </label>
    );
};
