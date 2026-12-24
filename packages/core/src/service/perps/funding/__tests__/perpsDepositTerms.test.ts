/* eslint-disable import/no-extraneous-dependencies */
import { Address, beginCell } from '@ton/core';
import { describe, expect, it } from 'vitest';
import { TRON_USDT_ASSET } from '../../../../entries/crypto/asset/constants';
import { tronAddressFromEvmHex } from '../../../tron-blockchain/tron-transaction';
import type { PerpsDepositQuote } from '../perpsDepositQuote';
import type { PerpsSecurityConfig } from '../../perpsSecurityConfig';
import { checkPerpsDepositTerms } from '../perpsDepositTerms';

const TOKEN = TRON_USDT_ASSET.address;
const SENDER = tronAddressFromEvmHex(`0x${'11'.repeat(20)}`);
const BRIDGE_HEX = '22'.repeat(20);
const calldata = (recipientHex: string, amount: bigint) =>
    `0xa9059cbb${'0'.repeat(24)}${recipientHex}${amount.toString(16).padStart(64, '0')}`;

const tronQuote = (over: Record<string, unknown> = {}, data = calldata(BRIDGE_HEX, 5_000_000n)) =>
    ({
        provider: 'funxyz',
        sender: SENDER,
        sourceAmountUnits: 5_000_000n,
        sourceAsset: { network: 'tron', tokenAddress: TOKEN, raw: 'tron/mainnet/trc20/x' },
        payloads: [{ payloadId: 'p', kind: 'main', to: TOKEN, valueUnits: 0n, data }],
        ...over
    } as unknown as PerpsDepositQuote);

describe('USD₮ from Tron through the bridge', () => {
    it('takes one transfer of the whole amount', () => {
        expect(checkPerpsDepositTerms(tronQuote(), { security: undefined })).toBeUndefined();
    });

    it('refuses another amount', () => {
        expect(() =>
            checkPerpsDepositTerms(tronQuote({}, calldata(BRIDGE_HEX, 4_000_000n)), {
                security: undefined
            })
        ).toThrow();
    });

    it('refuses a transfer back to the sender', () => {
        expect(() =>
            checkPerpsDepositTerms(tronQuote({}, calldata('11'.repeat(20), 5_000_000n)), {
                security: undefined
            })
        ).toThrow();
    });

    it('refuses a second payload', () => {
        const quote = tronQuote();
        expect(() =>
            checkPerpsDepositTerms(
                { ...quote, payloads: [...quote.payloads, ...quote.payloads] },
                { security: undefined }
            )
        ).toThrow();
    });
});

describe('USD₮ from TON through Omniston', () => {
    const sender = Address.parse(`0:${'ab'.repeat(32)}`);
    const elsewhere = Address.parse(`0:${'ef'.repeat(32)}`);
    const jettonWallet = Address.parse(`0:${'12'.repeat(32)}`).toString();
    const escrow = Address.parse(`0:${'cd'.repeat(32)}`);
    const security = {
        tonOmnistonEscrows: new Set([escrow.toRawString()])
    } as unknown as PerpsSecurityConfig;
    const terms = { security, tonJettonWallet: jettonWallet };
    const body = ({
        amount = 5_000_000n,
        destination = escrow,
        response = sender,
        custom = false,
        forward = 100_000_000n,
        order = true,
        orderOp = 0xc0a5f0d9,
        refund = sender
    } = {}) => {
        const cell = beginCell()
            .storeUint(0x0f8a7ea5, 32)
            .storeUint(0, 64)
            .storeCoins(amount)
            .storeAddress(destination)
            .storeAddress(response)
            .storeMaybeRef(custom ? beginCell().endCell() : null)
            .storeCoins(forward);
        if (order) {
            cell.storeBit(true).storeRef(
                beginCell()
                    .storeUint(orderOp, 32)
                    .storeBuffer(Buffer.alloc(32, 7))
                    .storeBit(false)
                    .storeAddress(refund)
                    .endCell()
            );
        } else {
            cell.storeBit(false);
        }
        return cell.endCell().toBoc().toString('base64');
    };
    const tonQuote = (data: string, valueUnits = 300_000_000n, to = jettonWallet) =>
        ({
            provider: 'omniston',
            sender: sender.toString(),
            sourceAmountUnits: 5_000_000n,
            sourceAsset: { network: 'ton', tokenAddress: '0:b113' },
            payloads: [{ payloadId: 'p', kind: 'main', to, valueUnits, data }]
        } as unknown as PerpsDepositQuote);

    it('takes one transfer to a signed escrow whose order refunds the sender', () => {
        expect(checkPerpsDepositTerms(tonQuote(body()), terms)).toBe(5_000_000n);
    });

    it('refuses an order that refunds another address', () => {
        expect(() =>
            checkPerpsDepositTerms(tonQuote(body({ refund: elsewhere })), terms)
        ).toThrow();
    });

    it('refuses a transfer with no escrow order in the forward payload', () => {
        for (const options of [{ order: false }, { orderOp: 0x12345678 }]) {
            expect(() => checkPerpsDepositTerms(tonQuote(body(options)), terms)).toThrow();
        }
    });

    it('refuses an excess address that is not the sender', () => {
        expect(() =>
            checkPerpsDepositTerms(tonQuote(body({ response: elsewhere })), terms)
        ).toThrow();
    });

    it('refuses an escrow the signed block does not list, a custom payload and a bad forward', () => {
        for (const options of [
            { destination: elsewhere },
            { custom: true },
            { forward: 0n },
            { forward: 400_000_000n }
        ]) {
            expect(() => checkPerpsDepositTerms(tonQuote(body(options)), terms)).toThrow();
        }
        expect(() =>
            checkPerpsDepositTerms(tonQuote(body()), {
                security: { tonOmnistonEscrows: new Set() } as unknown as PerpsSecurityConfig,
                tonJettonWallet: jettonWallet
            })
        ).toThrow();
    });

    it('refuses another amount and too much gas', () => {
        for (const amount of [4_000_000n, 6_000_000n]) {
            expect(() => checkPerpsDepositTerms(tonQuote(body({ amount })), terms)).toThrow();
        }
        expect(() => checkPerpsDepositTerms(tonQuote(body(), 1_500_000_000n), terms)).toThrow();
    });

    it('refuses a second message', () => {
        const quote = tonQuote(body());
        expect(() =>
            checkPerpsDepositTerms(
                { ...quote, payloads: [...quote.payloads, ...quote.payloads] },
                terms
            )
        ).toThrow();
    });

    it('refuses a message to a contract that is not the own jetton wallet', () => {
        const other = Address.parse(`0:${'34'.repeat(32)}`).toString();
        expect(() =>
            checkPerpsDepositTerms(tonQuote(body(), 300_000_000n, other), terms)
        ).toThrow();
    });

    it('refuses a swap deposit with no jetton wallet to check against', () => {
        expect(() => checkPerpsDepositTerms(tonQuote(body()), { security: undefined })).toThrow();
    });

    it('refuses a jetton source paid as a relay deposit', () => {
        const quote = tonQuote(body());
        expect(() =>
            checkPerpsDepositTerms(
                {
                    ...quote,
                    provider: 'relay',
                    payloads: [
                        {
                            ...quote.payloads[0],
                            to: escrow.toString(),
                            valueUnits: 5_000_000n,
                            data: beginCell()
                                .storeUint(0, 32)
                                .storeStringTail(`0x${'ab'.repeat(32)}`)
                                .endCell()
                                .toBoc()
                                .toString('base64')
                        }
                    ]
                } as unknown as PerpsDepositQuote,
                {
                    security: {
                        relayTonDepositories: new Set([escrow.toRawString()])
                    } as unknown as PerpsSecurityConfig
                }
            )
        ).toThrow();
    });
});
