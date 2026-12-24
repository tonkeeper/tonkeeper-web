import { useEffect, useState } from 'react';
import BigNumber from 'bignumber.js';

import { fromAmountInput, withoutLeadingZeros } from '@tonkeeper/core/dist/utils/numberFormat';

const FIAT_DECIMALS = 2;

/**
 * The state of an amount field that can be typed in the token or in fiat and
 * filled by a MAX toggle. `amount` is always in the token; `converted` is the
 * other unit's value, unset while there is no price.
 */
export const useAmountEntry = (options: {
    /** Fiat price of one token; without it the entry cannot flip to fiat. */
    price: BigNumber | undefined;
    decimals: number;
    /** Decimals the flipped unit is typed with; 2, for fiat, unless given. */
    fiatDecimals?: number;
    maxAmount: BigNumber | undefined;
    initialAmount?: string;
    readOnly?: boolean;
    /** Drops the zeros typed before a digit, so 0 then 1 gives `1`. */
    trimLeadingZeros?: boolean;
    /** A tap on MAX before `maxAmount` is known waits and fills the field once it is. */
    waitForMax?: boolean;
}) => {
    const { price, decimals, fiatDecimals = FIAT_DECIMALS, maxAmount, readOnly } = options;
    const [input, setInput] = useState(options.initialAmount ?? '');
    const [inFiat, setInFiat] = useState(false);
    const [isMax, setIsMax] = useState(false);
    const [maxPending, setMaxPending] = useState(false);
    // Flipping back without an edit restores the exact previous input;
    // reconverting each time would shrink the amount through the round-down.
    const [inputBeforeFlip, setInputBeforeFlip] = useState<string | undefined>();

    const canFlip = price !== undefined && price.gt(0);
    const parsedInput = new BigNumber(input || '0');
    const amount = inFiat ? (canFlip ? parsedInput.div(price) : new BigNumber(0)) : parsedInput;
    const converted = inFiat ? amount : price ? amount.multipliedBy(price) : undefined;

    const onInputChange = (value: string) => {
        if (readOnly) return;
        if (value !== '' && !/^\d*([.,]\d*)?$/.test(value)) return;
        setIsMax(false);
        setMaxPending(false);
        setInputBeforeFlip(undefined);
        const typed = fromAmountInput(value);
        setInput(options.trimLeadingZeros ? withoutLeadingZeros(typed) : typed);
    };

    const fillMax = (max: BigNumber) => {
        setInFiat(false);
        setInputBeforeFlip(undefined);
        setIsMax(true);
        setInput(max.decimalPlaces(decimals, BigNumber.ROUND_DOWN).toFixed());
    };

    const onToggleMax = () => {
        if (readOnly) return;
        if (!maxAmount) {
            if (options.waitForMax) setMaxPending(pending => !pending);
            return;
        }
        if (isMax) {
            setIsMax(false);
            setInput('');
            return;
        }
        fillMax(maxAmount);
    };

    const maxKnown = maxAmount !== undefined;
    useEffect(() => {
        if (!maxPending || !maxAmount) return;
        setMaxPending(false);
        if (!readOnly) fillMax(maxAmount);
        // Only the limit becoming known fills a waiting MAX.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [maxPending, maxKnown]);

    /** Fills the field again after MAX moved, and stays on MAX. */
    const onRefillMax = () => {
        if (!maxAmount || readOnly || !isMax) return;
        setInputBeforeFlip(undefined);
        setInput(
            inFiat && price && canFlip
                ? maxAmount
                      .multipliedBy(price)
                      .decimalPlaces(fiatDecimals, BigNumber.ROUND_DOWN)
                      .toFixed()
                : maxAmount.decimalPlaces(decimals, BigNumber.ROUND_DOWN).toFixed()
        );
    };

    /** Fills the field with a token amount, as a share of the balance does. */
    const onSetAmount = (value: BigNumber) => {
        if (readOnly) return;
        setInFiat(false);
        setIsMax(false);
        setMaxPending(false);
        setInputBeforeFlip(undefined);
        setInput(value.decimalPlaces(decimals, BigNumber.ROUND_DOWN).toFixed());
    };

    const onToggleFiat = () => {
        if (!canFlip) return;
        const n = new BigNumber(input || '0');
        if (n.gt(0)) {
            const next =
                inputBeforeFlip ??
                (inFiat
                    ? n.div(price).decimalPlaces(decimals, BigNumber.ROUND_DOWN).toFixed()
                    : n
                          .multipliedBy(price)
                          .decimalPlaces(fiatDecimals, BigNumber.ROUND_DOWN)
                          .toFixed());
            setInputBeforeFlip(input);
            setInput(next);
        }
        setInFiat(v => !v);
    };

    return {
        input,
        inFiat,
        isMax,
        /** MAX was tapped and waits for its amount. */
        maxPending,
        canFlip,
        amount,
        converted,
        onInputChange,
        onToggleMax,
        onRefillMax,
        onSetAmount,
        onToggleFiat
    };
};
