import { FC, ReactNode, useEffect, useMemo, useState } from 'react';
import BigNumber from 'bignumber.js';

import { CryptoCurrency } from '@tonkeeper/core/dist/entries/crypto';
import { BRAND_CONFIG } from '@tonkeeper/core/dist/config/brand';

import {
    formatAmount,
    fromAmountInput,
    toAmountInput
} from '@tonkeeper/core/dist/utils/numberFormat';
import { Button } from '../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';
import { cn } from '../../../../libs/css';
import { useAppContext } from '../../../../hooks/appContext';
import { useTranslation } from '../../../../hooks/translation';
import { useRate } from '../../../../state/rates';
import IcSwapVertical16 from '../../../../icons/components/IcSwapVertical16';

export interface StakingAmountScreenProps {
    isOpen: boolean;
    onClose: () => void;
    onBack?: () => void;
    /** Custom top-left control (the info button on the stake screen). */
    topBarLeft?: ReactNode;
    title: string;
    /** Balance shown in the "Available: …" label. */
    available: BigNumber | undefined;
    /** Value MAX fills in and the 25 / 50 / 75 % presets scale (may hold a reserve back). */
    maxAmount: BigNumber | undefined;
    /**
     * Validates the typed amount. A returned message turns the amount red and
     * replaces the Continue label on the disabled footer button (e.g.
     * "Max 2 343.8 GRAM", "Min 1 GRAM"). Called only for amounts > 0.
     */
    getAmountError: (amount: BigNumber) => string | undefined;
    /** Bubble under the presets that explains an amount error (why the balance falls short). */
    getAmountErrorHint?: (amount: BigNumber) => string | undefined;
    /** Bubble pointing at MAX while MAX is on, when MAX holds part of the balance back. */
    maxHint?: string;
    /** "Add Funds" link next to the available balance. */
    onAddFunds?: () => void;
    /** Seed value when stepping back from the confirm screen. */
    initialAmount?: string;
    /**
     * The amount is fixed (TF pools allow full withdrawal only) — typing and
     * the presets are disabled.
     */
    readOnly?: boolean;
    /**
     * Content under the available-balance row (pool cell, hints). The
     * function form receives the live TON amount.
     */
    children?: ReactNode | ((tonAmount: BigNumber) => ReactNode);
    onContinue: (amount: BigNumber, isMax: boolean) => void;
    /** Continue shows a spinner while the transaction encodes. */
    continueLoading?: boolean;
}

const PRESET_SHARES = [25, 50, 75] as const;
const BUBBLE_TIMEOUT_MS = 4000;

/**
 * Static explainer bubble under the presets row, its tip pointing up at MAX
 * (`end`) or at the row center. Bubble and tip are both placed against the
 * row, so the tip lands on the MAX center: (row width − 3 gaps of 8px) / 8.
 */
const PresetsBubble: FC<{ text: string; align: 'center' | 'end' }> = ({ text, align }) => (
    <>
        <span
            aria-hidden
            className={cn(
                'pointer-events-none absolute top-full z-30 mt-[5px] size-0 border-x-[7px] border-b-[7px] border-x-transparent border-b-backgroundContentTint',
                align === 'end' ? 'right-[calc((100%-24px)/8-7px)]' : 'left-1/2 -translate-x-1/2'
            )}
        />
        <span
            role="tooltip"
            className={cn(
                'pointer-events-none absolute top-full z-30 mt-3 w-max max-w-[200px] rounded-xl bg-backgroundContentTint px-3 py-2 text-body2 text-textPrimary shadow-[0_4px_16px_rgba(0,0,0,0.16),0_16px_64px_rgba(0,0,0,0.16)]',
                align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2'
            )}
        >
            {text}
        </span>
    </>
);

/**
 * Hero amount-entry screen shared by the stake and unstake flows: the
 * centered amount card with a fiat-flip pill, the available balance with an
 * optional Add Funds link, the 25 / 50 / 75 % / MAX presets and a Continue
 * footer that names what is wrong with the amount. The flow supplies the
 * content under the balance row via `children`.
 */
export const StakingAmountScreen: FC<StakingAmountScreenProps> = ({
    isOpen,
    onClose,
    onBack,
    topBarLeft,
    title,
    available,
    maxAmount,
    getAmountError,
    getAmountErrorHint,
    maxHint,
    onAddFunds,
    initialAmount,
    readOnly,
    children,
    onContinue,
    continueLoading
}) => {
    const { t } = useTranslation();
    const { fiat } = useAppContext();
    const { data: tonRate } = useRate(CryptoCurrency.TON);
    const price = useMemo(
        () => (tonRate?.prices !== undefined ? new BigNumber(tonRate.prices) : undefined),
        [tonRate?.prices]
    );

    const [input, setInput] = useState(initialAmount ?? '');
    const [inFiat, setInFiat] = useState(false);
    const [isMax, setIsMax] = useState(false);
    // Flipping back without an edit restores the exact previous input;
    // reconverting each time would shrink the amount through the round-down.
    const [inputBeforeFlip, setInputBeforeFlip] = useState<string | undefined>();

    const parsedInput = new BigNumber(input || '0');
    const tonAmount = inFiat
        ? price && price.gt(0)
            ? parsedInput.div(price)
            : new BigNumber(0)
        : parsedInput;
    const converted = inFiat ? tonAmount : price ? tonAmount.multipliedBy(price) : undefined;

    const amountError = tonAmount.gt(0) ? getAmountError(tonAmount) : undefined;
    const amountErrorHint = amountError ? getAmountErrorHint?.(tonAmount) : undefined;
    const continueEnabled = tonAmount.gt(0) && !amountError;
    const presetsEnabled = !!maxAmount && maxAmount.gt(0) && !readOnly;

    const onInputChange = (value: string) => {
        if (readOnly) return;
        if (value !== '' && !/^\d*([.,]\d*)?$/.test(value)) return;
        setIsMax(false);
        setInputBeforeFlip(undefined);
        setInput(fromAmountInput(value));
    };

    const fillTon = (amount: BigNumber, max: boolean) => {
        setInFiat(false);
        setInputBeforeFlip(undefined);
        setIsMax(max);
        setInput(amount.decimalPlaces(9, BigNumber.ROUND_DOWN).toFixed());
    };

    const onToggleMax = () => {
        if (!maxAmount || readOnly) return;
        if (isMax) {
            setIsMax(false);
            setInput('');
            return;
        }
        fillTon(maxAmount, true);
    };

    const onToggleFiat = () => {
        if (!price || price.lte(0)) return;
        const n = new BigNumber(input || '0');
        if (n.gt(0)) {
            const next =
                inputBeforeFlip ??
                (inFiat
                    ? n.div(price).decimalPlaces(9, BigNumber.ROUND_DOWN).toFixed()
                    : n.multipliedBy(price).decimalPlaces(2, BigNumber.ROUND_DOWN).toFixed());
            setInputBeforeFlip(input);
            setInput(next);
        }
        setInFiat(v => !v);
    };

    const coinSymbol = BRAND_CONFIG.coinSymbol;
    const unit = inFiat ? fiat : coinSymbol;
    // The pill shows the converted value with a currency-code suffix
    // ("8,801.17 USD"), not the symbol-prefixed fiat format.
    const convertedText = `${formatAmount(converted ?? new BigNumber(0))} ${
        inFiat ? coinSymbol : fiat
    }`;

    const footerLabel = amountError ?? (tonAmount.gt(0) ? t('continue') : t('enter_amount_title'));
    const bubble = amountErrorHint
        ? { text: amountErrorHint, align: 'center' as const }
        : isMax && maxHint
        ? { text: maxHint, align: 'end' as const }
        : undefined;

    // The bubble is a transient explainer: it appears when MAX or an
    // over-MAX amount brings it up, then goes on any press or after a pause.
    const bubbleText = bubble?.text;
    const [bubbleShown, setBubbleShown] = useState(false);
    useEffect(() => {
        if (!bubbleText) {
            setBubbleShown(false);
            return undefined;
        }
        setBubbleShown(true);
        const hide = () => setBubbleShown(false);
        const timer = window.setTimeout(hide, BUBBLE_TIMEOUT_MS);
        document.addEventListener('pointerdown', hide);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('pointerdown', hide);
        };
    }, [bubbleText, input]);

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            onBack={onBack}
            topBarLeft={topBarLeft}
            topBarTitle={title}
            variant="content"
            mobileHeight="full"
        >
            <div className="flex flex-col pb-4">
                <div className="flex h-[156px] flex-col items-center justify-center rounded-medium bg-backgroundContent px-4">
                    <div className="flex w-full max-w-full items-baseline justify-center gap-1.5 overflow-hidden">
                        <input
                            value={toAmountInput(input)}
                            onChange={e => onInputChange(e.target.value)}
                            type="text"
                            autoComplete="off"
                            inputMode="decimal"
                            placeholder="0"
                            autoFocus
                            readOnly={readOnly}
                            aria-label={title}
                            aria-invalid={!!amountError}
                            size={1}
                            className={cn(
                                '[field-sizing:content] min-w-[1ch] max-w-full bg-transparent text-num1 outline-none',
                                amountError
                                    ? 'text-accentRed placeholder:text-accentRed'
                                    : 'text-textPrimary placeholder:text-textPrimary'
                            )}
                        />
                        <span className="shrink-0 text-num3 text-textSecondary">{unit}</span>
                    </div>
                    <button
                        type="button"
                        onClick={onToggleFiat}
                        disabled={!price || price.lte(0)}
                        className={cn(
                            'flex max-w-full items-center gap-1 rounded-full border-[1.5px] border-buttonTertiaryBackground px-4 py-2 text-body1 text-textSecondary',
                            price && price.gt(0)
                                ? 'cursor-pointer transition-colors hover:border-buttonTertiaryBackgroundHighlighted'
                                : 'cursor-default'
                        )}
                    >
                        <span className="min-w-0 truncate">{convertedText}</span>
                        {price && price.gt(0) && <IcSwapVertical16 className="size-4 shrink-0" />}
                    </button>
                </div>

                {/* The native apps put the presets over their on-screen
                    keyboard; without one they sit right under the amount. */}
                <div className="relative mt-3 flex gap-2">
                    {PRESET_SHARES.map(share => (
                        <Button
                            key={share}
                            variant="secondary"
                            size="small"
                            disabled={!presetsEnabled}
                            onClick={() =>
                                maxAmount && fillTon(maxAmount.multipliedBy(share).div(100), false)
                            }
                            className="min-w-0 flex-1"
                        >
                            {share}%
                        </Button>
                    ))}
                    <Button
                        variant="secondary"
                        size="small"
                        aria-pressed={isMax}
                        disabled={!presetsEnabled}
                        onClick={onToggleMax}
                        className="min-w-0 flex-1"
                    >
                        {t('staking_max')}
                    </Button>
                    {bubble && bubbleShown && (
                        <PresetsBubble text={bubble.text} align={bubble.align} />
                    )}
                </div>

                <div className="flex items-start gap-4 py-3 text-body2">
                    <span className="min-w-0 flex-1 truncate text-textSecondary">
                        {t('staking_available_label')}:{' '}
                        {formatAmount(available ?? new BigNumber(0))} {coinSymbol}
                    </span>
                    {onAddFunds && (
                        <button
                            type="button"
                            onClick={onAddFunds}
                            className="shrink-0 cursor-pointer text-textAccent transition-opacity duration-100 hover:opacity-80"
                        >
                            {t('wallet_add_funds')}
                        </button>
                    )}
                </div>

                {typeof children === 'function' ? children(tonAmount) : children}
            </div>

            <ModalFooterPortal>
                <ModalFooter>
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        disabled={!continueEnabled}
                        loading={continueLoading}
                        onClick={() => onContinue(tonAmount, isMax)}
                    >
                        {footerLabel}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
