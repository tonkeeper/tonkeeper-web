/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { GaslessV2OperationFromJSON } from '../../../batteryApi';
import { operationWireJson, signedPayloadOf } from '../evmGaslessSigning';

const AUTHORIZATION_ID = '15510159-99f3-4383-b0a3-e7ab2d9191ef';
const DELEGATE_ID = '58f9ef50-c814-432b-b314-5c3e8e8106cf';

// Signed payloads as chain-kit returns them, for the public "abandon … about" test seed.
const SIGNED_AUTHORIZATION = `{"type":"eip7702/authorization/signed","chain_id":"bsc/mainnet","payload_id":"${AUTHORIZATION_ID}","meta":{"data":{"y_parity":0,"r":"0x2ca8de7b142cb32d8136680481269bf6dd0f80b32d70cf5bf0c810e6f5c78ed6","s":"0x0c809fd40b7bc4c41902eed5309c051dc3c9ce16bd607757d2b0d21d5abacc40"}}}`;
const SIGNED_DELEGATE = `{"type":"eip7821/hermes/delegate/signed","chain_id":"bsc/mainnet","payload_id":"${DELEGATE_ID}","meta":{"data":"0x1c5848e6ef6b73493611b226eddbf5c624eb9e1501d3e4db1b86ee9d48eb5cda752f292a0109313f6323f6d58948050e1b453bc44741e058d7f02b2d47072c7f1b"}}`;

describe('operationWireJson', () => {
    it('gives chain-kit the relayer field names, not the generated client ones', () => {
        const operation = GaslessV2OperationFromJSON({
            id: 'op-1',
            type: 'transfer',
            payloads: [
                {
                    id: AUTHORIZATION_ID,
                    type: 'eip7702/authorization',
                    chain_id: 'bsc/mainnet',
                    version: 1,
                    meta: {
                        address: '0x24b576BC271823bF9C24BE627B4363b9b00191e9',
                        nonce: 0,
                        chainId: 56
                    }
                },
                {
                    id: DELEGATE_ID,
                    type: 'eip7821/hermes/delegate',
                    chain_id: 'bsc/mainnet',
                    version: 1,
                    fee: { type: 'value', asset_id: 'battery/mainnet', data: { amount: '2' } },
                    meta: { digest: '0x01' }
                }
            ]
        });

        const wire = JSON.parse(operationWireJson(operation));

        expect(wire.payloads[0].chain_id).toBe('bsc/mainnet');
        expect(wire.payloads[0]).not.toHaveProperty('chainId');
        expect(wire.payloads[0].meta.chainId).toBe(56);
        expect(wire.payloads[1].fee.asset_id).toBe('battery/mainnet');
    });
});

describe('signedPayloadOf', () => {
    it('sends the authorization signature as chain-kit wrote it', () => {
        expect(signedPayloadOf(SIGNED_AUTHORIZATION, AUTHORIZATION_ID)).toEqual({
            type: 'eip7702/authorization/signed',
            chainId: 'bsc/mainnet',
            payloadId: AUTHORIZATION_ID,
            meta: {
                data: {
                    y_parity: 0,
                    r: '0x2ca8de7b142cb32d8136680481269bf6dd0f80b32d70cf5bf0c810e6f5c78ed6',
                    s: '0x0c809fd40b7bc4c41902eed5309c051dc3c9ce16bd607757d2b0d21d5abacc40'
                }
            }
        });
    });

    it('keeps the delegate signature at meta.data, not wrapped a second time', () => {
        const signed = signedPayloadOf(SIGNED_DELEGATE, DELEGATE_ID);

        expect(signed.type).toBe('eip7821/hermes/delegate/signed');
        expect(signed.meta.data).toMatch(/^0x[0-9a-f]{130}$/);
    });

    it('refuses a signed payload for another payload id', () => {
        expect(() => signedPayloadOf(SIGNED_DELEGATE, AUTHORIZATION_ID)).toThrow(
            /unexpected signed payload/
        );
    });

    it('refuses text that is not a signed payload', () => {
        expect(() => signedPayloadOf('0x1c58', DELEGATE_ID)).toThrow(/no JSON/);
        expect(() =>
            signedPayloadOf('{"type":"eip7821/hermes/delegate","meta":{}}', DELEGATE_ID)
        ).toThrow(/unexpected signed payload/);
    });
});
