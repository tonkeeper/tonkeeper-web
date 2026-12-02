/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { Address, beginCell, internal, SendMode, toNano } from '@ton/core';
import { TonWalletStandard, WalletVersion } from '../../../../entries/wallet';
import { TwoFAMessageSender } from '../two-fa-message-sender';

const address = (n: number) => Address.parse('0:' + n.toString(16).padStart(64, '0'));

const wallet = {
    id: address(1).toRawString(),
    rawAddress: address(1).toRawString(),
    publicKey: '0'.repeat(64),
    version: WalletVersion.V5R1
} as TonWalletStandard;

const plugin = address(2);

const createSender = () =>
    new TwoFAMessageSender({} as never, wallet, vi.fn() as never, plugin.toRawString());

const message = (to: Address) =>
    internal({
        to,
        value: toNano(0.01),
        bounce: true,
        body: beginCell().storeUint(0x1234, 32).endCell()
    });

describe('TwoFAMessageSender own plugin check', () => {
    it('rejects send to the own plugin', async () => {
        await expect(
            createSender().send({
                messages: [message(address(3)), message(plugin)],
                sendMode: SendMode.PAY_GAS_SEPARATELY
            })
        ).rejects.toThrow('2FA plugin');
    });

    it('rejects estimate to the own plugin given in friendly form', async () => {
        await expect(
            createSender().estimate({
                messages: [message(Address.parse(plugin.toString({ testOnly: false })))],
                sendMode: SendMode.PAY_GAS_SEPARATELY
            })
        ).rejects.toThrow('2FA plugin');
    });
});
