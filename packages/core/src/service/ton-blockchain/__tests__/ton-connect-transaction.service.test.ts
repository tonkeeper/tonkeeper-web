/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { assertNoTwoFAExtensionDestination } from '../ton-connect-transaction.service';
import { TwoFAEncoder } from '../encoder/two-fa-encoder';
import { TonConnectTransactionPayload } from '../../../entries/tonConnect';

const WALLET = '0:' + '11'.repeat(32);
const OTHER = '0:' + '22'.repeat(32);
const api = {} as never;
const extension = new TwoFAEncoder(api, WALLET).pluginAddress;

const payload = (
    addresses: string[],
    variants?: TonConnectTransactionPayload['messagesVariants']
): TonConnectTransactionPayload =>
    ({
        valid_until: Math.floor(Date.now() / 1000) + 60,
        messages: addresses.map(address => ({ address, amount: '1' })),
        messagesVariants: variants
    } as TonConnectTransactionPayload);

describe('assertNoTwoFAExtensionDestination', () => {
    it('lets messages to other addresses through', () => {
        expect(() =>
            assertNoTwoFAExtensionDestination(api, WALLET, payload([OTHER, WALLET]))
        ).not.toThrow();
    });

    it('refuses a message to the extension address in any form', () => {
        for (const address of [
            extension.toRawString(),
            extension.toString({ bounceable: true }),
            extension.toString({ bounceable: false })
        ]) {
            expect(() =>
                assertNoTwoFAExtensionDestination(api, WALLET, payload([OTHER, address]))
            ).toThrow();
        }
    });

    it('refuses the extension address in a fee variant', () => {
        expect(() =>
            assertNoTwoFAExtensionDestination(
                api,
                WALLET,
                payload([OTHER], {
                    battery: { messages: [{ address: extension.toRawString(), amount: '1' }] }
                } as TonConnectTransactionPayload['messagesVariants'])
            )
        ).toThrow();
    });

    it('checks against the extension of the sending wallet only', () => {
        const otherExtension = new TwoFAEncoder(api, OTHER).pluginAddress;
        expect(otherExtension.equals(extension)).toBe(false);
        expect(() =>
            assertNoTwoFAExtensionDestination(api, WALLET, payload([otherExtension.toString()]))
        ).not.toThrow();
    });
});
