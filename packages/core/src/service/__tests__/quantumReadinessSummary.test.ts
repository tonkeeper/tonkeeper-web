/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { quantumBackupOutcome, summarizeQuantumWallets } from '../quantumReadinessSummary';

describe('summarizeQuantumWallets', () => {
    it('says nothing without wallets', () => {
        expect(summarizeQuantumWallets([])).toBeUndefined();
    });

    it('is not ready while no wallet is ready', () => {
        expect(summarizeQuantumWallets(['not-ready', 'not-ready'])).toEqual({
            status: 'not-ready',
            ready: 0,
            total: 2
        });
    });

    it('counts the ready wallets while some are not', () => {
        expect(summarizeQuantumWallets(['ready', 'not-ready', 'ready'])).toEqual({
            status: 'partly',
            ready: 2,
            total: 3
        });
    });

    it('is ready only when every wallet is', () => {
        expect(summarizeQuantumWallets(['ready', 'ready'])?.status).toBe('ready');
        expect(summarizeQuantumWallets(['ready', 'unknown'])).toBeUndefined();
    });

    it('is preparing while any wallet is', () => {
        expect(summarizeQuantumWallets(['ready', 'not-ready', 'preparing'])?.status).toBe(
            'preparing'
        );
    });
});

describe('quantumBackupOutcome', () => {
    it('waits until every wallet is settled', () => {
        expect(quantumBackupOutcome([])).toBe('pending');
        expect(quantumBackupOutcome(['ready', 'preparing'])).toBe('pending');
        expect(quantumBackupOutcome(['ready', 'unknown'])).toBe('pending');
    });

    it('tells a full, a partial and a failed backup apart', () => {
        expect(quantumBackupOutcome(['ready', 'ready'])).toBe('done');
        expect(quantumBackupOutcome(['ready', 'not-ready'])).toBe('partial');
        expect(quantumBackupOutcome(['not-ready', 'not-ready'])).toBe('failed');
    });
});
