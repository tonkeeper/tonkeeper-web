/* eslint-disable import/no-extraneous-dependencies */
import BigNumber from 'bignumber.js';
import { Address } from '@ton/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetAmount } from '../../../entries/crypto/asset/asset-amount';
import { TON_ASSET } from '../../../entries/crypto/asset/constants';
import { TonAsset } from '../../../entries/crypto/asset/ton-asset';
import { scaledUIMultiplierOne } from '../../../entries/crypto/asset/scaled-ui';
import { BLOCKCHAIN_NAME } from '../../../entries/crypto';
import { NotEnoughBalanceError } from '../../../errors/NotEnoughBalanceError';
import { TonEstimation } from '../../../entries/send';
import { GaslessMessageSender } from '../sender';
import { TonAssetTransactionService, TransferParams } from '../ton-asset-transaction.service';

const balances = new Map<string, bigint>();

vi.mock('../utils', async importOriginal => ({
    ...(await importOriginal<typeof import('../utils')>()),
    assertBalanceEnough: async (_api: unknown, total: BigNumber | bigint, asset: TonAsset) => {
        const required = new BigNumber(total.toString());
        const balance = new BigNumber((balances.get(asset.id) ?? 0n).toString());
        if (required.gt(balance)) {
            throw new NotEnoughBalanceError(
                'not enough',
                new AssetAmount({ asset, weiAmount: balance }),
                new AssetAmount({ asset, weiAmount: required })
            );
        }
    }
}));

vi.mock('../encoder/ton-encoder', () => ({
    TonEncoder: class {
        encodeTransfer = async () => ({});
    }
}));

vi.mock('../encoder/jetton-encoder', () => ({
    JettonEncoder: class {
        static jettonTransferAmount = 50_000_000n;

        encodeTransfer = async () => ({});
    }
}));

const JETTON: TonAsset = {
    id: 'TON-' + 'jetton',
    symbol: 'USDT',
    name: 'USDT',
    decimals: 6,
    image: '',
    scaledUIMultiplier: scaledUIMultiplierOne,
    address: Address.parse('EQBynBO23ywHy_CgarY9NK9FTz0yDsG82PtcbSTQgGoXwiuA'),
    blockchain: BLOCKCHAIN_NAME.TON,
    verification: 'whitelist'
};

const WALLET = { rawAddress: '0:' + '11'.repeat(32) } as never;

const tonFee = (wei: number): TonEstimation => ({
    fee: {
        type: 'ton-asset',
        extra: new AssetAmount({ asset: TON_ASSET, weiAmount: wei })
    }
});

const jettonFee = (wei: number): TonEstimation => ({
    fee: {
        type: 'ton-asset',
        extra: new AssetAmount({ asset: JETTON, weiAmount: wei })
    }
});

const walletSender = (estimation: TonEstimation) => ({ estimate: async () => estimation } as never);

const gaslessSender = (estimation: TonEstimation) => {
    const sender = Object.create(GaslessMessageSender.prototype);
    Object.defineProperty(sender, 'excessAddress', { value: '0:' + '33'.repeat(32) });
    sender.estimate = async () => estimation;
    sender.withConfirmedCommission = () => sender;
    return sender;
};

const tonParams = (wei: number, isMax = false): TransferParams => ({
    to: '0:' + '22'.repeat(32),
    amount: new AssetAmount({ asset: TON_ASSET, weiAmount: wei }),
    isMax
});

const jettonParams = (wei: number, extra: Partial<{ isMax: boolean }> = {}): TransferParams => ({
    to: '0:' + '22'.repeat(32),
    amount: new AssetAmount({ asset: JETTON, weiAmount: wei }),
    ...extra
});

const service = () => new TonAssetTransactionService({} as never, WALLET);

describe('TonAssetTransactionService', () => {
    beforeEach(() => {
        balances.clear();
        balances.set(TON_ASSET.id, 1_000_000_000n);
        balances.set(JETTON.id, 10_000_000n);
    });

    describe('estimate of a TON transfer', () => {
        it('throws when amount plus fee exceeds the balance', async () => {
            await expect(
                service().estimate(walletSender(tonFee(5_000_000)), tonParams(999_000_000))
            ).rejects.toBeInstanceOf(NotEnoughBalanceError);
        });

        it('passes when amount plus fee fits the balance', async () => {
            await expect(
                service().estimate(walletSender(tonFee(5_000_000)), tonParams(900_000_000))
            ).resolves.toBeDefined();
        });

        it('passes a max send', async () => {
            await expect(
                service().estimate(walletSender(tonFee(5_000_000)), tonParams(1_000_000_000, true))
            ).resolves.toBeDefined();
        });
    });

    describe('estimate of a gasless jetton transfer', () => {
        it('throws when amount plus commission exceeds the jetton balance', async () => {
            await expect(
                service().estimate(gaslessSender(jettonFee(500_000)), jettonParams(9_700_000))
            ).rejects.toBeInstanceOf(NotEnoughBalanceError);
        });

        it('passes when amount plus commission fits the jetton balance', async () => {
            await expect(
                service().estimate(gaslessSender(jettonFee(300_000)), jettonParams(9_700_000))
            ).resolves.toBeDefined();
        });

        it('leaves the commission out for a max estimate that deducts it from the amount', async () => {
            await expect(
                service().estimate(gaslessSender(jettonFee(300_000)), {
                    ...jettonParams(10_000_000, { isMax: true }),
                    commissionFromAmount: true
                } as TransferParams)
            ).resolves.toBeDefined();
        });
    });

    describe('send of a gasless jetton transfer', () => {
        it('throws for a max amount whose commission is not covered', async () => {
            await expect(
                service().send(
                    gaslessSender(jettonFee(350_000)),
                    jettonFee(350_000),
                    jettonParams(9_700_000, { isMax: true })
                )
            ).rejects.toBeInstanceOf(NotEnoughBalanceError);
        });
    });
});
