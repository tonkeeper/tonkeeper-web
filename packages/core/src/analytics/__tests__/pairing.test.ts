/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { PairingSession } from '../pairing';

const session = () => {
    const on = { action: vi.fn(), exit: vi.fn() };
    return { on, pairing: new PairingSession(on) };
};

describe('PairingSession', () => {
    it('reports the first action once and the furthest step on leave', () => {
        const { on, pairing } = session();
        pairing.action('camera_opened');
        pairing.reach('connected');
        pairing.action('camera_opened');
        pairing.leave();
        pairing.leave();

        expect(on.action).toHaveBeenCalledTimes(1);
        expect(on.exit).toHaveBeenCalledTimes(1);
        expect(on.exit).toHaveBeenCalledWith({
            pairing_last_step: 'connected',
            pairing_exit_reason: 'back'
        });
    });

    it('keeps the unresolved blocker as the exit reason', () => {
        const { on, pairing } = session();
        pairing.block('camera_permission_denied');
        pairing.leave();

        expect(on.exit).toHaveBeenCalledWith({
            pairing_last_step: 'none',
            pairing_exit_reason: 'camera_permission_denied'
        });
    });

    it('waits for a running import and stays silent when it succeeds', () => {
        const { on, pairing } = session();
        pairing.importStarted();
        pairing.leave();
        pairing.importSucceeded();

        expect(on.exit).not.toHaveBeenCalled();
    });

    it('sees each device once', () => {
        const { pairing } = session();
        expect(pairing.foundDevice('a')).toBe(true);
        expect(pairing.foundDevice('a')).toBe(false);
    });
});
