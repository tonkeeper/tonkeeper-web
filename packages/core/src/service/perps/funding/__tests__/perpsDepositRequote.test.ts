/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import {
    journaledDepositMatchesQuote,
    PERPS_MAX_REQUOTE_DELAY_MS,
    PERPS_SIGNING_WINDOW_MS,
    PerpsConfirmedTerms,
    perpsRequoteDecision,
    perpsRequoteDelayMs,
    perpsRequoteIsAcceptable,
    perpsSigningDeadlineMs
} from '../perpsDepositRequote';
import type { PerpsDepositQuote } from '../perpsDepositQuote';
import type { PerpsPendingDeposit } from '../perpsFundingJournal';

const confirmed: PerpsConfirmedTerms = {
    route: 'crosschainSwap',
    provider: 'relay',
    sourceAssetId: 'base/mainnet/erc20/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
    sourceAmountUnits: 5_000_000n,
    creditedUnits: 10_000_000n,
    networkFeeUnits: 100n
};

describe('perpsSigningDeadlineMs', () => {
    it('is a minute from now when the quote lasts longer', () => {
        expect(perpsSigningDeadlineMs(1_000_000, 0)).toBe(PERPS_SIGNING_WINDOW_MS);
    });

    it('is the quote expiry when that comes first', () => {
        expect(perpsSigningDeadlineMs(20_000, 0)).toBe(20_000);
    });
});

describe('perpsRequoteDelayMs', () => {
    it('is capped above for a far expiry', () => {
        expect(perpsRequoteDelayMs(10 * 86_400_000, 0)).toBe(PERPS_MAX_REQUOTE_DELAY_MS);
    });

    it('asks shortly before expiry, never sooner than the floor', () => {
        expect(perpsRequoteDelayMs(20_000, 0)).toBe(15_000);
        expect(perpsRequoteDelayMs(1_000, 0)).toBe(2_000);
    });
});

describe('perpsRequoteIsAcceptable', () => {
    it('accepts the same terms', () => {
        expect(perpsRequoteIsAcceptable(confirmed, confirmed)).toBe(true);
    });

    it('accepts a credit that fell by exactly 1% and refuses one that fell further', () => {
        expect(
            perpsRequoteIsAcceptable(confirmed, { ...confirmed, creditedUnits: 9_900_000n })
        ).toBe(true);
        expect(
            perpsRequoteIsAcceptable(confirmed, { ...confirmed, creditedUnits: 9_899_999n })
        ).toBe(false);
    });

    it('refuses a changed route, provider, asset or amount', () => {
        expect(perpsRequoteIsAcceptable(confirmed, { ...confirmed, route: 'directGateway' })).toBe(
            false
        );
        expect(perpsRequoteIsAcceptable(confirmed, { ...confirmed, provider: 'funxyz' })).toBe(
            false
        );
        expect(
            perpsRequoteIsAcceptable(confirmed, { ...confirmed, sourceAssetId: 'eth/mainnet/coin' })
        ).toBe(false);
        expect(
            perpsRequoteIsAcceptable(confirmed, { ...confirmed, sourceAmountUnits: 5_000_001n })
        ).toBe(false);
    });

    it('refuses a network fee that grew by one unit or cannot be read', () => {
        expect(perpsRequoteIsAcceptable(confirmed, { ...confirmed, networkFeeUnits: 100n })).toBe(
            true
        );
        expect(perpsRequoteIsAcceptable(confirmed, { ...confirmed, networkFeeUnits: 101n })).toBe(
            false
        );
        expect(
            perpsRequoteIsAcceptable(confirmed, { ...confirmed, networkFeeUnits: undefined })
        ).toBe(false);
    });

    it('accepts a credit that moved by a fraction of a cent with the provider fees', () => {
        expect(
            perpsRequoteIsAcceptable(confirmed, { ...confirmed, creditedUnits: 9_999_987n })
        ).toBe(true);
    });
});

describe('journaledDepositMatchesQuote', () => {
    const deposit = {
        sourceAssetId: confirmed.sourceAssetId.toUpperCase(),
        sourceAmountUnits: '5000000',
        transmission: { payloadsJson: '[{"id":"a"}]', source: { network: 'base' } }
    } as unknown as PerpsPendingDeposit;
    const quote = {
        sourceAsset: { raw: confirmed.sourceAssetId, network: 'base' },
        sourceAmountUnits: 5_000_000n,
        payloadsJson: '[{"id":"a"}]'
    } as unknown as PerpsDepositQuote;

    it('matches the same payloads, amount, asset and network', () => {
        expect(journaledDepositMatchesQuote(deposit, quote)).toBe(true);
    });

    it('refuses edited payloads, another amount or another network', () => {
        const withPayloads = (payloadsJson: string) =>
            ({ ...quote, payloadsJson } as unknown as PerpsDepositQuote);
        expect(journaledDepositMatchesQuote(deposit, withPayloads('[{"id":"b"}]'))).toBe(false);
        expect(
            journaledDepositMatchesQuote(deposit, { ...quote, sourceAmountUnits: 1n } as never)
        ).toBe(false);
        expect(
            journaledDepositMatchesQuote(deposit, {
                ...quote,
                sourceAsset: { raw: confirmed.sourceAssetId, network: 'arb' }
            } as never)
        ).toBe(false);
    });
});

describe('perpsRequoteIsAcceptable with unknown network fees', () => {
    const unknown = { ...confirmed, networkFeeUnits: undefined };

    it('refuses when the fee was known and is no longer, or the reverse', () => {
        expect(perpsRequoteIsAcceptable(confirmed, unknown, true)).toBe(false);
        expect(perpsRequoteIsAcceptable(unknown, confirmed, true)).toBe(false);
    });

    it('refuses two unknown fees until the user acknowledged them', () => {
        expect(perpsRequoteIsAcceptable(unknown, unknown)).toBe(false);
    });

    it('accepts two unknown fees the user acknowledged', () => {
        expect(perpsRequoteIsAcceptable(unknown, unknown, true)).toBe(true);
    });

    it('still refuses a fee that grew', () => {
        expect(perpsRequoteIsAcceptable(confirmed, { ...confirmed, networkFeeUnits: 101n })).toBe(
            false
        );
    });
});

describe('perpsRequoteDecision', () => {
    const same = {
        shownCreditUnits: 100n,
        nextCreditUnits: 100n,
        feeMethodChanged: false,
        needsTopUp: false
    };

    it('pays a quote that credits the same or more', () => {
        expect(perpsRequoteDecision(same)).toBe('pay');
        expect(perpsRequoteDecision({ ...same, nextCreditUnits: 101n })).toBe('pay');
    });

    it('asks first when the new quote credits less', () => {
        expect(perpsRequoteDecision({ ...same, nextCreditUnits: 99n })).toBe('askPriceChanged');
    });

    it('pays a slightly smaller credit that reads the same on screen', () => {
        const next = { ...same, shownCreditUnits: 5_734_900n, nextCreditUnits: 5_730_100n };
        expect(perpsRequoteDecision({ ...next, readsSame: true })).toBe('pay');
        expect(perpsRequoteDecision({ ...next, readsSame: false })).toBe('askPriceChanged');
    });

    it('asks about a drop above 1% even when it reads the same', () => {
        expect(perpsRequoteDecision({ ...same, nextCreditUnits: 98n, readsSame: true })).toBe(
            'askPriceChanged'
        );
        expect(perpsRequoteDecision({ ...same, needsTopUp: true, readsSame: true })).toBe(
            'waitForTap'
        );
    });

    it('waits for its own tap when the new quote costs more, even if it credits more', () => {
        expect(perpsRequoteDecision({ ...same, costsMore: true, nextCreditUnits: 101n })).toBe(
            'waitForTap'
        );
    });

    it('waits for its own tap when the fee method changed or a top-up is needed', () => {
        expect(perpsRequoteDecision({ ...same, feeMethodChanged: true })).toBe('waitForTap');
        expect(perpsRequoteDecision({ ...same, needsTopUp: true, nextCreditUnits: 50n })).toBe(
            'waitForTap'
        );
    });
});
