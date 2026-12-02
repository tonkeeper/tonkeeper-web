import { Address, Cell, Dictionary, loadMessageRelaxed } from '@ton/core';
import { MultisigConfig } from './types';

export type MultisigOrderViolation =
    | 'duplicate_signers'
    | 'duplicate_proposers'
    | 'threshold_above_unique'
    | 'nested_self_call'
    | 'mixed_order';

export class MultisigOrderError extends Error {
    constructor(public readonly violation: MultisigOrderViolation) {
        super(`Multisig order rejected: ${violation}`);
        this.name = 'MultisigOrderError';
    }
}

const OP_BITS = 32;
const EXECUTE_INTERNAL = 0xa32c59bf;
const SEND_MESSAGE = 0xf1381e5b;
const UPDATE_MULTISIG_PARAMS = 0x1d0cfbd3;

export function hasDuplicateAddresses(addresses: Address[]): boolean {
    return addresses.some((a, i) => addresses.findIndex(b => b.equals(a)) !== i);
}

export function validateMultisigConfig(
    config: Omit<MultisigConfig, 'allowArbitrarySeqno'>
): MultisigOrderViolation | null {
    if (hasDuplicateAddresses(config.signers)) {
        return 'duplicate_signers';
    }

    if (hasDuplicateAddresses(config.proposers)) {
        return 'duplicate_proposers';
    }

    if (config.threshold > config.signers.length) {
        return 'threshold_above_unique';
    }

    return null;
}

export function diffAddressSlots(prev: Address[], next: Address[]) {
    const removed = [...prev];
    const added: Address[] = [];

    for (const address of next) {
        const index = removed.findIndex(r => r.equals(address));
        if (index === -1) {
            added.push(address);
        } else {
            removed.splice(index, 1);
        }
    }

    const reordered =
        added.length === 0 && removed.length === 0 && next.some((a, i) => !a.equals(prev[i]));

    return { added, removed, reordered };
}

export function assertNoNestedSelfCall(orderBody: Cell, multisigAddress: string) {
    const multisig = Address.parse(multisigAddress);
    const dict = orderBody
        .beginParse()
        .loadDictDirect(Dictionary.Keys.Uint(8), Dictionary.Values.Cell());

    for (const key of dict.keys()) {
        const action = dict.get(key)!.beginParse();
        if (action.loadUint(OP_BITS) !== SEND_MESSAGE) {
            continue;
        }

        action.loadUint(8);
        const message = loadMessageRelaxed(action.loadRef().beginParse());
        if (message.info.type !== 'internal' || !message.info.dest.equals(multisig)) {
            continue;
        }

        const body = message.body.beginParse();
        if (body.remainingBits >= OP_BITS && body.preloadUint(OP_BITS) === EXECUTE_INTERNAL) {
            throw new MultisigOrderError('nested_self_call');
        }
    }
}

export function assertOrderHasNoMixedUpdate(orderBody: Cell) {
    const dict = orderBody
        .beginParse()
        .loadDictDirect(Dictionary.Keys.Uint(8), Dictionary.Values.Cell());
    const keys = dict.keys();
    const hasUpdate = keys.some(
        k => dict.get(k)!.beginParse().preloadUint(OP_BITS) === UPDATE_MULTISIG_PARAMS
    );

    if (hasUpdate && keys.length > 1) {
        throw new MultisigOrderError('mixed_order');
    }
}
