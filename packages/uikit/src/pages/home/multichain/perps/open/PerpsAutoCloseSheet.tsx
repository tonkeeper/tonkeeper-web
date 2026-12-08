import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { useTranslation } from '../../../../../hooks/translation';
import { Button } from '../../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../../primitives/Modal';
import {
    EMPTY_AUTO_CLOSE_ENTRY,
    PerpsAutoCloseEntry,
    PerpsAutoCloseLeg,
    PerpsAutoCloseTerms,
    perpsAutoCloseEntryFault,
    perpsAutoClosePrice
} from './PerpsAutoCloseLeg';
import { PerpsOrderTitle, PerpsOrderType } from './PerpsOrderTitle';

export interface PerpsAutoCloseValue {
    takeProfitPrice?: BigNumber;
    stopLossPrice?: BigNumber;
    /**
     * Set for a leg typed as a return on margin, signed (a stop loss is
     * negative): the venue keeps that return when the fill moves the entry.
     */
    takeProfitRoiPercent?: BigNumber;
    stopLossRoiPercent?: BigNumber;
}

/**
 * The value with each leg typed as a return on margin priced again on these
 * terms, so it keeps that return when the order's price or leverage changes.
 * A return the new terms cannot reach (a trigger on the wrong side of the
 * price, or not a price at all) leaves that leg without a price.
 */
export const perpsAutoCloseResolved = (
    value: PerpsAutoCloseValue,
    terms: PerpsAutoCloseTerms
): PerpsAutoCloseValue => {
    const priceOf = (
        leg: 'takeProfit' | 'stopLoss',
        price: BigNumber | undefined,
        roiPercent: BigNumber | undefined
    ) => {
        if (!roiPercent) return price;
        const entry: PerpsAutoCloseEntry = { source: 'roi', text: roiPercent.abs().toFixed() };
        if (perpsAutoCloseEntryFault(leg, entry, terms)) return undefined;
        return perpsAutoClosePrice(leg, entry, terms) ?? price;
    };
    return {
        ...value,
        takeProfitPrice: priceOf('takeProfit', value.takeProfitPrice, value.takeProfitRoiPercent),
        stopLossPrice: priceOf('stopLoss', value.stopLossPrice, value.stopLossRoiPercent)
    };
};

/** A leg typed as a return that the terms the value was priced on could not reach. */
export const perpsAutoCloseUnreachable = (
    value: PerpsAutoCloseValue,
    priced: PerpsAutoCloseValue
): boolean =>
    (value.takeProfitRoiPercent !== undefined && priced.takeProfitPrice === undefined) ||
    (value.stopLossRoiPercent !== undefined && priced.stopLossPrice === undefined);

const entryOf = (
    price: BigNumber | undefined,
    roiPercent: BigNumber | undefined
): PerpsAutoCloseEntry =>
    roiPercent
        ? { source: 'roi', text: roiPercent.abs().toFixed() }
        : price
        ? { source: 'price', text: price.toFixed() }
        : EMPTY_AUTO_CLOSE_ENTRY;

const roiOf = (leg: 'takeProfit' | 'stopLoss', entry: PerpsAutoCloseEntry, price?: BigNumber) => {
    if (!price || entry.source !== 'roi') return undefined;
    const typed = new BigNumber(entry.text);
    return leg === 'takeProfit' ? typed : typed.negated();
};

/**
 * Sets the prices a position closes itself at: a take profit, a
 * stop loss, both or neither. Nothing changes until Set. Mount it when it
 * opens, so that it starts from the prices the form holds.
 */
export const PerpsAutoCloseSheet: FC<
    PerpsAutoCloseTerms & {
        isOpen: boolean;
        onClose: () => void;
        /** The position's margin in USD. */
        margin: BigNumber;
        value: PerpsAutoCloseValue;
        /** A limit order's reference price is its own, not the market's current one. */
        orderType?: PerpsOrderType;
        onApply: (value: PerpsAutoCloseValue) => void;
        /** Set while Set sends the change to the venue. */
        applying?: boolean;
        error?: string;
        /** Keeps Set off, as when the triggers it would replace could not be read. */
        locked?: boolean;
    }
> = ({ isOpen, onClose, margin, value, orderType, onApply, applying, error, locked, ...terms }) => {
    const { t } = useTranslation();
    const [takeProfit, setTakeProfit] = useState(() =>
        entryOf(value.takeProfitPrice, value.takeProfitRoiPercent)
    );
    const [stopLoss, setStopLoss] = useState(() =>
        entryOf(value.stopLossPrice, value.stopLossRoiPercent)
    );

    const faulty =
        perpsAutoCloseEntryFault('takeProfit', takeProfit, terms) !== undefined ||
        perpsAutoCloseEntryFault('stopLoss', stopLoss, terms) !== undefined;

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            variant="content"
            topBarTitle={
                <PerpsOrderTitle
                    title={t('perps_auto_close_title')}
                    price={terms.referencePrice}
                    priceKind={orderType === 'limit' ? 'order' : 'current'}
                    withoutOrderType
                />
            }
        >
            <div className="flex flex-col gap-2 pb-4">
                <PerpsAutoCloseLeg
                    leg="takeProfit"
                    entry={takeProfit}
                    onChange={setTakeProfit}
                    terms={terms}
                    margin={margin}
                />
                <PerpsAutoCloseLeg
                    leg="stopLoss"
                    entry={stopLoss}
                    onChange={setStopLoss}
                    terms={terms}
                    margin={margin}
                />
                {error && (
                    <p role="alert" className="px-1 pt-1 text-center text-body2 text-accentRed">
                        {error}
                    </p>
                )}
            </div>

            <ModalFooterPortal>
                <ModalFooter>
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        disabled={locked || faulty || !terms.referencePrice}
                        loading={applying}
                        onClick={() => {
                            const takeProfitPrice = perpsAutoClosePrice(
                                'takeProfit',
                                takeProfit,
                                terms
                            );
                            const stopLossPrice = perpsAutoClosePrice('stopLoss', stopLoss, terms);
                            onApply({
                                takeProfitPrice,
                                stopLossPrice,
                                takeProfitRoiPercent: roiOf(
                                    'takeProfit',
                                    takeProfit,
                                    takeProfitPrice
                                ),
                                stopLossRoiPercent: roiOf('stopLoss', stopLoss, stopLossPrice)
                            });
                        }}
                    >
                        {t('perps_open_set')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
