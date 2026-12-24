import type {
    LedgerModelSchema,
    PairingActionSchema,
    PairingExitReasonSchema,
    PairingLastStepSchema
} from './generated';

const STEPS: PairingLastStepSchema[] = [
    'none',
    'action',
    'device_found',
    'connected',
    'app_opened',
    'accounts_view'
];

export type PairingBlocker = Exclude<PairingExitReasonSchema, 'back' | 'other'>;

export interface PairingExit {
    pairing_last_step: PairingLastStepSchema;
    pairing_exit_reason: PairingExitReasonSchema;
}

/**
 * One visit of a hardware pairing screen. It ends either with a success or with a single exit
 * report, which waits for an import still being written so that a screen closed by that import
 * does not count as left.
 */
export class PairingSession {
    private step: PairingLastStepSchema = 'none';

    private blocker: PairingBlocker | undefined;

    private acted = false;

    private devices = new Set<string>();

    private succeeded = false;

    private left = false;

    private pending = false;

    private exited = false;

    constructor(
        private readonly on: {
            action: (action: PairingActionSchema) => void;
            exit: (exit: PairingExit) => void;
        }
    ) {}

    /** Reports the first action of the visit only, and none after the exit report. */
    action(action: PairingActionSchema) {
        if (this.exited) return;
        this.reach('action');
        if (this.acted) return;
        this.acted = true;
        this.on.action(action);
    }

    /** True the first time this device is seen during the visit. */
    foundDevice(deviceId: string): boolean {
        if (this.exited) return false;
        this.reach('device_found');
        if (this.devices.has(deviceId)) return false;
        this.devices.add(deviceId);
        return true;
    }

    /** Progress never moves back, and it resolves whatever blocked the user before. */
    reach(step: PairingLastStepSchema) {
        this.blocker = undefined;
        if (STEPS.indexOf(step) > STEPS.indexOf(this.step)) {
            this.step = step;
        }
    }

    block(blocker: PairingBlocker) {
        this.blocker = blocker;
    }

    importStarted() {
        this.pending = true;
    }

    importFailed() {
        this.pending = false;
        this.block('error');
        this.flush();
    }

    importSucceeded() {
        this.pending = false;
        this.succeeded = true;
    }

    enter() {
        this.left = false;
    }

    leave() {
        this.left = true;
        this.flush();
    }

    private flush() {
        if (!this.left || this.pending || this.succeeded || this.exited) return;
        this.exited = true;
        this.on.exit({
            pairing_last_step: this.step,
            pairing_exit_reason: this.blocker ?? 'back'
        });
    }
}

const LEDGER_MODELS: Record<string, LedgerModelSchema> = {
    nanoS: 'nano_s',
    nanoSP: 'nano_s_plus',
    nanoX: 'nano_x',
    stax: 'stax',
    europa: 'flex',
    apex: 'nano_gen5'
};

export const toLedgerModel = (deviceModelId: string | undefined) =>
    deviceModelId === undefined ? undefined : LEDGER_MODELS[deviceModelId] ?? 'unknown';

export const toCameraBlocker = (error: Error): PairingBlocker =>
    error.name === 'NotAllowedError' ? 'camera_permission_denied' : 'error';

export const toLedgerBlocker = (
    error: Error,
    connectionType: 'wire' | 'bluetooth'
): PairingBlocker => {
    if (connectionType !== 'bluetooth') return 'error';
    const { cause } = error as { cause?: unknown };
    const { name, message } = cause instanceof Error ? cause : error;
    // The library keeps only the message of a failed device request, so the name is not enough.
    if (
        name === 'SecurityError' ||
        name === 'NotAllowedError' ||
        /not authorized|permission/i.test(message)
    ) {
        return 'bluetooth_permission_denied';
    }
    return message === 'Ledger is not supported' || /turned off/i.test(message)
        ? 'bluetooth_off'
        : 'error';
};
