/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { Address, beginCell, Cell, internal } from '@ton/core';
import {
    assertNoNestedSelfCall,
    assertOrderHasNoMixedUpdate,
    diffAddressSlots,
    MultisigOrderError,
    validateMultisigConfig
} from '../multisig-order-guard';
import { MultisigOp, packMultisigOrderBody } from '../multisig-utils';

const addr = (n: number) => new Address(0, Buffer.alloc(32, n));
const [A, B, V, MULTISIG] = [addr(1), addr(2), addr(3), addr(4)];

const transfer = (to: Address, body?: Cell) => ({
    type: 'transfer' as const,
    sendMode: 3,
    message: internal({ to, value: 1n, body })
});

const nestedBody = beginCell()
    .storeUint(MultisigOp.multisig.execute_internal, 32)
    .storeUint(0, 64)
    .endCell();

describe('validateMultisigConfig', () => {
    it('accepts unique slots', () => {
        expect(validateMultisigConfig({ threshold: 2, signers: [A, B, V], proposers: [] })).toBe(
            null
        );
    });

    it('rejects a duplicate signer', () => {
        expect(validateMultisigConfig({ threshold: 1, signers: [A, A, V], proposers: [] })).toBe(
            'duplicate_signers'
        );
    });

    it('rejects a duplicate proposer', () => {
        expect(validateMultisigConfig({ threshold: 1, signers: [A, V], proposers: [B, B] })).toBe(
            'duplicate_proposers'
        );
    });

    it('allows one address in signers and proposers', () => {
        expect(validateMultisigConfig({ threshold: 1, signers: [A, V], proposers: [A] })).toBe(
            null
        );
    });

    it('treats raw and friendly forms as one address', () => {
        const friendly = Address.parse(A.toString());
        expect(
            validateMultisigConfig({ threshold: 1, signers: [A, friendly], proposers: [] })
        ).toBe('duplicate_signers');
    });

    it('checks the threshold against the unique count', () => {
        expect(validateMultisigConfig({ threshold: 3, signers: [A, B, V], proposers: [] })).toBe(
            null
        );
        expect(validateMultisigConfig({ threshold: 4, signers: [A, B, V], proposers: [] })).toBe(
            'threshold_above_unique'
        );
    });
});

describe('diffAddressSlots', () => {
    it('shows an added duplicate slot', () => {
        const diff = diffAddressSlots([A, V], [A, A, V]);
        expect(diff.added).toEqual([A]);
        expect(diff.removed).toEqual([]);
        expect(diff.reordered).toBe(false);
    });

    it('marks a reorder with the same set', () => {
        const diff = diffAddressSlots([A, B, V], [B, A, V]);
        expect(diff.added).toEqual([]);
        expect(diff.removed).toEqual([]);
        expect(diff.reordered).toBe(true);
    });

    it('reports no change for identical lists', () => {
        const diff = diffAddressSlots([A, V], [A, V]);
        expect(diff).toEqual({ added: [], removed: [], reordered: false });
    });
});

describe('assertNoNestedSelfCall', () => {
    it('rejects a self-call with execute_internal', () => {
        const body = packMultisigOrderBody([transfer(MULTISIG, nestedBody)]);
        expect(() => assertNoNestedSelfCall(body, MULTISIG.toRawString())).toThrow(
            MultisigOrderError
        );
    });

    it('allows a transfer with a body to another address', () => {
        const body = packMultisigOrderBody([transfer(B, nestedBody)]);
        expect(() => assertNoNestedSelfCall(body, MULTISIG.toRawString())).not.toThrow();
    });
});

describe('assertOrderHasNoMixedUpdate', () => {
    it('rejects an update next to a transfer', () => {
        const body = packMultisigOrderBody([
            { type: 'update', threshold: 1, signers: [A], proposers: [] },
            transfer(B)
        ]);
        expect(() => assertOrderHasNoMixedUpdate(body)).toThrow(MultisigOrderError);
    });

    it('allows a lone update', () => {
        const body = packMultisigOrderBody([
            { type: 'update', threshold: 1, signers: [A], proposers: [] }
        ]);
        expect(() => assertOrderHasNoMixedUpdate(body)).not.toThrow();
    });
});
