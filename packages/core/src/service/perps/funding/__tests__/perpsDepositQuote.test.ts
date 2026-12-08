/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import type { DepositQuote, DepositQuoteRequest } from '../../../../perpsApiGenerated';
import {
    PerpsDepositQuoteError,
    PerpsDepositQuoteErrorKind,
    readPerpsDepositQuote
} from '../perpsDepositQuote';
import { PERPS_USDC_ETHEREUM_ASSET_ID } from '../perpsFundingAssetId';

const NOW_MS = 1_800_000_000_000;
const WALLET = '0x1111111111111111111111111111111111111111';
const DEPOSITORY = '0x2222222222222222222222222222222222222222';
const HERMES = '0x3333333333333333333333333333333333333333';
const BASE_USDC = 'base/mainnet/erc20/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const TON_ADDRESS = 'EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N';

interface Fixture {
    quote: DepositQuote;
    request: DepositQuoteRequest;
    rawPayloads: unknown[];
}

const fixture = (args: {
    sourceAsset: string;
    sourceAmount: string;
    credited: string;
    tracked: boolean;
    rawPayloads: unknown[];
}): Fixture => {
    const request = {
        sourceAsset: args.sourceAsset,
        sourceAmount: args.sourceAmount,
        senderAddress: WALLET,
        destinationAddress: WALLET
    } as DepositQuoteRequest;
    const quote = {
        quoteId: 'q-1',
        provider: args.tracked ? 'relay' : 'direct',
        expiresAt: new Date(NOW_MS + 30_000),
        input: {
            assetId: args.sourceAsset,
            amount: args.sourceAmount,
            address: WALLET
        },
        output: {
            assetId: PERPS_USDC_ETHEREUM_ASSET_ID,
            amount: args.credited,
            minAmount: args.credited,
            address: WALLET
        },
        tracking: args.tracked ? { executionId: 'exec-1' } : undefined,
        operation: { id: 'op-1', payloads: [] }
    } as unknown as DepositQuote;
    return { quote, request, rawPayloads: args.rawPayloads };
};

const read = (f: Fixture) =>
    readPerpsDepositQuote({
        quote: f.quote,
        rawPayloads: f.rawPayloads,
        request: f.request,
        nowMs: NOW_MS
    });

const refusedWith = (f: Fixture): PerpsDepositQuoteErrorKind | undefined => {
    try {
        read(f);
    } catch (e) {
        if (e instanceof PerpsDepositQuoteError) return e.kind;
        throw e;
    }
    return undefined;
};

const tonFixture = (meta: Record<string, unknown>) =>
    fixture({
        sourceAsset: 'ton/mainnet/coin',
        sourceAmount: '5000000000',
        credited: '5000000',
        tracked: true,
        rawPayloads: [
            {
                id: 'p1',
                version: 1,
                type: 'main',
                chain_id: 'ton/mainnet',
                meta: { to: TON_ADDRESS, value: '5000000000', ...meta }
            }
        ]
    });

const evmFixture = (network: string, authorization?: unknown) =>
    fixture({
        sourceAsset: `${network}/mainnet/coin`,
        sourceAmount: '1000000000000000000',
        credited: '5000000',
        tracked: true,
        rawPayloads: [
            {
                id: 'p1',
                version: 1,
                type: 'main',
                chain_id: `${network}/mainnet`,
                meta: { to: DEPOSITORY, value: '1000000000000000000', data: '0x', authorization }
            }
        ]
    });

describe('TON payload fields', () => {
    it('accepts a plain message', () => {
        expect(refusedWith(tonFixture({}))).toBeUndefined();
    });

    it('refuses format and seqno', () => {
        expect(refusedWith(tonFixture({ format: 'v4' }))).toBe('unexpectedTonField');
        expect(refusedWith(tonFixture({ seqno: 7 }))).toBe('unexpectedTonField');
    });

    it('accepts expire_at inside the next 600 s only', () => {
        const nowS = NOW_MS / 1000;
        expect(refusedWith(tonFixture({ expire_at: nowS + 300 }))).toBeUndefined();
        expect(refusedWith(tonFixture({ expire_at: nowS + 600 }))).toBeUndefined();
        expect(refusedWith(tonFixture({ expire_at: nowS + 601 }))).toBe('unexpectedTonField');
        expect(refusedWith(tonFixture({ expire_at: nowS - 1 }))).toBe('unexpectedTonField');
        expect(refusedWith(tonFixture({ expire_at: '9999999999' }))).toBe('unexpectedTonField');
    });

    it('accepts bounce as a boolean only', () => {
        expect(refusedWith(tonFixture({ bounce: false }))).toBeUndefined();
        expect(refusedWith(tonFixture({ bounce: true }))).toBeUndefined();
        expect(refusedWith(tonFixture({ bounce: 'false' }))).toBe('unexpectedTonField');
        expect(refusedWith(tonFixture({ bounce: 0 }))).toBe('unexpectedTonField');
    });
});

describe('minimum deposit', () => {
    const usdcFixture = (entered: string, credited: string) =>
        fixture({
            sourceAsset: BASE_USDC,
            sourceAmount: entered,
            credited,
            tracked: true,
            rawPayloads: [
                {
                    id: 'p1',
                    version: 1,
                    type: 'main',
                    chain_id: 'base/mainnet',
                    meta: { to: DEPOSITORY, value: '0', data: '0x' }
                }
            ]
        });

    it('refuses 0.5 USDC entered when the backend credits 1 USDC', () => {
        expect(refusedWith(usdcFixture('500000', '1000000'))).toBe('belowGatewayMinimum');
    });

    it('accepts 1 USDC entered and credited', () => {
        expect(refusedWith(usdcFixture('1000000', '1000000'))).toBeUndefined();
    });
});

describe('direct route', () => {
    const direct = (entered: string, credited: string) =>
        fixture({
            sourceAsset: PERPS_USDC_ETHEREUM_ASSET_ID,
            sourceAmount: entered,
            credited,
            tracked: false,
            rawPayloads: [
                {
                    id: 'p1',
                    version: 1,
                    type: 'main',
                    chain_id: 'eth/mainnet',
                    meta: { to: DEPOSITORY, value: '0', data: '0x' }
                }
            ]
        });

    it('refuses a credit that differs from the entered amount', () => {
        expect(refusedWith(direct('2000000', '3000000'))).toBe('directAmountMismatch');
    });

    it('accepts a credit equal to the entered amount', () => {
        expect(refusedWith(direct('2000000', '2000000'))).toBeUndefined();
    });
});

describe('EVM delegation', () => {
    const authorization = { chainId: 137, address: HERMES, nonce: 1 };

    it.each(['polygon', 'robinhood'])(
        'reads meta.authorization on %s and refuses a delegation nothing asked for',
        network => {
            expect(refusedWith(evmFixture(network, authorization))).toBe('malformedPayload');
        }
    );

    it('accepts a payment with no authorization on polygon', () => {
        expect(refusedWith(evmFixture('polygon'))).toBeUndefined();
    });

    it('refuses a malformed authorization', () => {
        expect(refusedWith(evmFixture('polygon', { chainId: 137 }))).toBe('malformedPayload');
    });
});
