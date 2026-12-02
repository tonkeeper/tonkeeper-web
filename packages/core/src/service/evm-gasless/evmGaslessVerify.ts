import type { GaslessV2Operation } from '../../batteryApi';
import { EvmGaslessCall, FEE_TRANSFER_SELECTOR, isEvmAddress } from './evmGaslessCall';
import { EvmGaslessError } from './evmGaslessRelayer';

/** The only contract an account may be delegated to for a relayed operation. */
export const HERMES_IMPLEMENTATIONS: ReadonlySet<string> = new Set([
    '0x24b576bc271823bf9c24be627b4363b9b00191e9'
]);

const AUTHORIZATION_TYPE = 'eip7702/authorization';
const DELEGATE_TYPE = 'eip7821/hermes/delegate';
const PAYLOAD_VERSION = 1;
/** The delegate keeps a signed Execute valid for at most a day, as iOS holds it. */
const LONGEST_EXECUTE_DEADLINE_S = 24n * 60n * 60n;

// chain-kit signs the delegate document as EIP-712 typed data with the types it carries, so the
// types, the primary type and the whole domain are pinned to Hermes: any other document could
// authorize something else on an account delegated elsewhere.
const HERMES_NAME = 'Hermes';
const HERMES_VERSION = 'v1.0.0';
const DOMAIN_FIELDS = [
    ['name', 'string'],
    ['version', 'string'],
    ['chainId', 'uint256'],
    ['verifyingContract', 'address'],
    ['salt', 'bytes32']
];
const EXECUTE_FIELDS = [
    ['mode', 'bytes32'],
    ['calls', 'Call[]'],
    ['nonce', 'uint256'],
    ['deadline', 'uint256']
];
const CALL_FIELDS = [
    ['target', 'address'],
    ['value', 'uint256'],
    ['data', 'bytes']
];

const mismatch = (what: string) =>
    new EvmGaslessError(
        'rejected',
        `The relayer's operation does not match the confirmed transfer: ${what}`
    );

const lower = (value: unknown): string => String(value ?? '').toLowerCase();

const sameFields = (declared: unknown, expected: string[][]): boolean =>
    Array.isArray(declared) &&
    declared.length === expected.length &&
    declared.every((field, i) => {
        const entry = objectOf(field);
        return entry?.name === expected[i][0] && entry?.type === expected[i][1];
    });

const hermesSalt = (implementation: string): string =>
    `0x${implementation.toLowerCase().replace(/^0x/, '').padStart(64, '0')}`;

const quantity = (value: unknown): bigint | undefined => {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
        return BigInt(value);
    }
    if (typeof value === 'bigint') return value;
    if (typeof value !== 'string' || !/^(0x[0-9a-fA-F]+|\d+)$/.test(value)) return undefined;
    return BigInt(value);
};

const objectOf = (value: unknown): Record<string, unknown> | undefined => {
    let parsed = value;
    if (typeof value === 'string') {
        try {
            parsed = JSON.parse(value);
        } catch {
            return undefined;
        }
    }
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : undefined;
};

/** `transfer(address,uint256)` calldata: the amount it moves, when `data` is exactly that. */
const feeTransferAmount = (data: string): bigint | undefined => {
    const hex = data.toLowerCase().replace(/^0x/, '');
    if (hex.length !== 8 + 64 + 64 || !hex.startsWith(FEE_TRANSFER_SELECTOR)) return undefined;
    if (!hex.slice(8, 8 + 24).match(/^0{24}$/)) return undefined;
    return BigInt(`0x${hex.slice(8 + 64)}`);
};

// ERC-7821 batch mode: call type, exec type, 4 zero bytes, the 0x78210001 selector, then a
// 2-bit policy per call counted from the last byte.
const EXEC_DEFAULT = 0x00;
const EXEC_TRY = 0x01;
const REVERTING = 0b01;
const INTERRUPTING = 0b10;

const batchMode = (execType: number, policies: number[]): string => {
    const bytes = [0x01, execType, 0, 0, 0, 0, 0x78, 0x21, 0x00, 0x01, ...new Array(22).fill(0)];
    policies.forEach((policy, index) => {
        const bit = index * 2;
        bytes[bytes.length - 1 - Math.floor(bit / 8)] |= policy << bit % 8;
    });
    return `0x${bytes.map(b => b.toString(16).padStart(2, '0')).join('')}`;
};

/**
 * The modes the wallet signs. Without a fee call every call runs or the batch reverts. With one,
 * the fee goes first and reverts the batch if it fails; the confirmed calls after it either
 * interrupt the batch or revert it all.
 */
const allowedModes = (feeCall: boolean, callCount: number): string[] =>
    feeCall
        ? [
              batchMode(EXEC_TRY, [REVERTING, ...new Array(callCount).fill(INTERRUPTING)]),
              batchMode(EXEC_TRY, new Array(callCount + 1).fill(REVERTING))
          ]
        : [batchMode(EXEC_DEFAULT, [])];

/**
 * Refuses an operation the wallet would sign for more than the user confirmed. The relayer's
 * answer is not trusted: the signatures move assets, so before any of them is made the delegation
 * must target the known Hermes contract on the chain being sent on, and the delegate's calls must
 * be at most one transfer of the fee token worth no more than the confirmed fee, on the fee
 * token's own contract, then the confirmed calls; the batch mode must be one the wallet expects,
 * and the Execute must expire within a day. Battery pays off chain, so a Battery operation adds no
 * call.
 */
export const verifyRelayedOperation = (args: {
    operation: GaslessV2Operation;
    sender: string;
    /** The numeric EVM chain id the calls run on. */
    chainId: bigint;
    calls: EvmGaslessCall[];
    feeKind: 'battery' | 'token';
    confirmedFee: bigint;
    /** The relayer's id of the fee asset; a token fee call must target its contract. */
    feeAssetId: string;
    /** Milliseconds since the epoch; the signing time the deadline is held to. */
    now?: number;
}): void => {
    const { operation, calls } = args;
    const delegates = operation.payloads.filter(p => p.type === DELEGATE_TYPE);
    if (delegates.length !== 1) throw mismatch('delegate count');
    const authorizations = operation.payloads.filter(p => p.type === AUTHORIZATION_TYPE);
    if (authorizations.length > 1 || authorizations.length + 1 !== operation.payloads.length) {
        throw mismatch('payloads');
    }
    if (
        operation.payloads.some(
            p => p.chainId !== delegates[0].chainId || p.version !== PAYLOAD_VERSION
        )
    ) {
        throw mismatch('payloads');
    }

    for (const payload of operation.payloads) {
        if (payload.type !== AUTHORIZATION_TYPE) continue;
        const chainId = quantity(payload.meta.chainId ?? payload.meta.chain_id);
        if (chainId === undefined || chainId === 0n || chainId !== args.chainId) {
            throw mismatch('authorization chain');
        }
        if (!HERMES_IMPLEMENTATIONS.has(lower(payload.meta.address))) {
            throw mismatch('authorization contract');
        }
    }

    const document = objectOf(delegates[0].meta.data);
    const domain = objectOf(document?.domain);
    const message = objectOf(document?.message);
    if (!document || !domain || !message) throw mismatch('delegate document');
    const types = objectOf(document.types);
    if (
        document.primaryType !== 'Execute' ||
        !types ||
        Object.keys(types).some(k => !['EIP712Domain', 'Execute', 'Call'].includes(k)) ||
        !sameFields(types.Execute, EXECUTE_FIELDS) ||
        !sameFields(types.Call, CALL_FIELDS) ||
        (types.EIP712Domain !== undefined && !sameFields(types.EIP712Domain, DOMAIN_FIELDS))
    ) {
        throw mismatch('delegate types');
    }
    if (
        domain.name !== HERMES_NAME ||
        domain.version !== HERMES_VERSION ||
        ![...HERMES_IMPLEMENTATIONS].some(h => lower(domain.salt) === hermesSalt(h))
    ) {
        throw mismatch('delegate domain');
    }
    if (lower(domain.verifyingContract) !== lower(args.sender)) throw mismatch('delegate account');
    if (quantity(domain.chainId) !== args.chainId) throw mismatch('delegate chain');

    const now = BigInt(Math.floor((args.now ?? Date.now()) / 1000));
    const deadline = quantity(message.deadline);
    if (
        quantity(message.nonce) === undefined ||
        deadline === undefined ||
        deadline <= now ||
        deadline > now + LONGEST_EXECUTE_DEADLINE_S
    ) {
        throw mismatch('nonce or deadline');
    }

    const signed = Array.isArray(message.calls) ? message.calls : undefined;
    if (!signed) throw mismatch('delegate calls');
    const extra = signed.length - calls.length;
    if (extra < 0 || extra > (args.feeKind === 'token' ? 1 : 0)) throw mismatch('call count');
    if (!allowedModes(extra === 1, calls.length).includes(lower(message.mode))) {
        throw mismatch('execute mode');
    }

    calls.forEach((call, i) => {
        const item = objectOf(signed[i + extra]);
        if (
            !item ||
            lower(item.target) !== lower(call.to) ||
            quantity(item.value ?? 0) !== call.value ||
            lower(item.data || '0x') !== lower(call.data || '0x')
        ) {
            throw mismatch(`call ${i + 1}`);
        }
    });

    if (extra === 1) {
        const [, , , feeContract = ''] = args.feeAssetId.split('/');
        const fee = objectOf(signed[0]);
        const amount = fee && feeTransferAmount(String(fee.data ?? ''));
        if (
            !fee ||
            !isEvmAddress(String(fee.target ?? '')) ||
            !isEvmAddress(feeContract) ||
            lower(fee.target) !== lower(feeContract) ||
            quantity(fee.value ?? 0) !== 0n ||
            amount === undefined ||
            amount > args.confirmedFee
        ) {
            throw mismatch('fee call');
        }
    }
};
