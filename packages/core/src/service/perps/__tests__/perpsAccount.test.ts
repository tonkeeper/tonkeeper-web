/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import type { Account } from '../../../perpsApiGenerated';
import { perpsAccountStateOf } from '../perpsAccount';

const account = {
    l1Address: '0x52908400098527886e0f7030069857d2e4169ee7',
    accountIndex: 281,
    hasRoToken: false,
    collateral: '5.870000'
} as Account;

const balanceOf = (patch: Partial<Account>) => {
    const state = perpsAccountStateOf({ ...account, ...patch });
    return state.kind === 'active' ? state.availableBalance : state.kind;
};

describe('perpsAccountStateOf free funds', () => {
    it('takes the collateral of an account without a trading key', () => {
        expect(balanceOf({ hasL2Key: false })).toBe('5.870000');
    });

    it('leaves them unknown when a keyed account does not report them', () => {
        expect(balanceOf({ hasL2Key: true })).toBeUndefined();
    });

    it('prefers what the service reports', () => {
        expect(balanceOf({ hasL2Key: false, availableBalance: '1.5' })).toBe('1.5');
        expect(balanceOf({ hasL2Key: true, availableBalance: '1.5' })).toBe('1.5');
    });
});
