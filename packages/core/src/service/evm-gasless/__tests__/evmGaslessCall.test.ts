/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import {
    buildEvmTransferCall,
    erc20TransferData,
    evmGaslessPayload,
    relayerChainIdOfAsset
} from '../evmGaslessCall';

const SENDER = '0x9858effd232b4033e47d90003d41ec34ecaeda94';
const RECIPIENT = '0x1111111111111111111111111111111111111111';
const USDT = '0xdac17f958d2ee523a2206206994597c13d831ec7';

describe('evm gasless call', () => {
    it('takes the relayer chain id from the asset id', () => {
        expect(relayerChainIdOfAsset(`bsc/mainnet/bep20/${USDT}`)).toBe('bsc/mainnet');
    });

    it('builds a coin transfer as a plain value call', () => {
        const call = buildEvmTransferCall({
            sender: SENDER,
            assetId: 'eth/mainnet/coin',
            recipient: RECIPIENT,
            amount: 5n
        });
        expect(call).toMatchObject({
            to: RECIPIENT,
            value: 5n,
            data: '0x',
            chainId: 'eth/mainnet'
        });
    });

    it('builds a token transfer as transfer(address,uint256) on the contract', () => {
        const call = buildEvmTransferCall({
            sender: SENDER,
            assetId: `bsc/mainnet/bep20/${USDT}`,
            recipient: RECIPIENT,
            amount: 255n
        });
        expect(call?.to).toBe(USDT);
        expect(call?.value).toBe(0n);
        expect(call?.data).toBe(erc20TransferData(RECIPIENT, 255n));
        expect(call?.data.startsWith('0xa9059cbb')).toBe(true);
        expect(call?.data.endsWith('ff')).toBe(true);
        expect(call?.data).toHaveLength(2 + 8 + 64 + 64);
    });

    it('refuses what the relayer cannot carry', () => {
        expect(
            buildEvmTransferCall({
                sender: SENDER,
                assetId: 'eth/mainnet/coin',
                recipient: 'not-an-address',
                amount: 1n
            })
        ).toBeUndefined();
        expect(
            buildEvmTransferCall({
                sender: SENDER,
                assetId: `tron/mainnet/trc20/${USDT}`,
                recipient: RECIPIENT,
                amount: 1n
            })
        ).toBeUndefined();
    });

    it('writes the payload meta with a decimal value', () => {
        const payload = evmGaslessPayload({
            kind: 'transfer',
            chainId: 'eth/mainnet',
            sender: SENDER,
            to: RECIPIENT,
            value: 10n ** 18n,
            data: '0x'
        });
        expect(payload).toMatchObject({
            id: 'p_01',
            type: 'main',
            version: 1,
            meta: { to: RECIPIENT, value: '1000000000000000000', data: '0x' }
        });
    });
});
