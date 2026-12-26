import { describe, it, expect } from 'vitest';
import type { AccountMultichain } from '../../../entries/account';

import { buildSupportedNamespaces } from '../wcChains';
import { decodeSessionRequest } from '../wcRequestTypes';
import { BITCOIN_MAINNET } from '../wcBitcoinRequest';

const address = 'bc1q9vza2e8x573nczrlzms0wvx3gsqjx7vavgkx0l';

const account = {
    getWalletByChain: (chain: string) => chain === 'btc' ? {
        chain: 'btc',
        rawAddress: address,
        derivationPath: "m/84'/0'/0'/0/0"
    } : undefined
} as unknown as AccountMultichain;

const request = (method: string, protocol = 'bip322') => ({
    id: 1,
    topic: 'test-session',
    params: {
        chainId: BITCOIN_MAINNET,
        request: {
            method,
            params: {
                address,
                message: '48656c6c6f',
                protocol
            }
        }
    }
});

describe('Keeper Bitcoin integration', () => {
    it('advertises Bitcoin message signing only', () => {
        expect(buildSupportedNamespaces(account).bip122).toEqual({
            chains: [BITCOIN_MAINNET],
            methods: ['signMessage'],
            events: [],
            accounts: [`${BITCOIN_MAINNET}:${address}`]
        });
    });

    it('decodes a BIP-322 request', () => {
        expect(decodeSessionRequest(request('signMessage'))).toMatchObject({
            ok: true,
            payload: {
                network: 'btc',
                kind: 'bitcoin_signMessage',
                address,
                message: 'Hello'
            }
        });
    });

    it('rejects Bitcoin transaction signing', () => {
        expect(decodeSessionRequest(request('signTransaction'))).toEqual({
            ok: false,
            error: 'unsupported_method'
        });
    });

    it('rejects legacy message signing', () => {
        expect(decodeSessionRequest(request('signMessage', 'legacy'))).toEqual({
            ok: false,
            error: 'invalid_params'
        });
    });
});
