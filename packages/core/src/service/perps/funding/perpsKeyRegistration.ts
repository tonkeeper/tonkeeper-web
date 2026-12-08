import type {
    ChangePubKey,
    DepositQuote,
    DepositQuoteRequest,
    SignedOperation,
    SignedPayload
} from '../../../perpsApiGenerated';
import type { PerpsSecurityConfig } from '../perpsSecurityConfig';
import {
    PerpsDepositProviderFees,
    perpsDepositProviderFeesOf,
    PerpsDepositQuoteError,
    perpsDepositTermsOf
} from './perpsDepositQuote';
import {
    fundingNetworkOfChainId,
    PerpsFundingAssetId,
    PERPS_USDC_ETHEREUM_ASSET_ID,
    sameFundingAddress
} from './perpsFundingAssetId';

/** The trading key named on a deposit quote (`change_pub_key`). */
export interface PerpsKeyRegistration {
    readonly apiKeyIndex: number;
    /** `0x` and 40 bytes, lowercase. */
    readonly publicKey: string;
}

/**
 * `changePubKey` resolves this index to the caller's own account when the
 * call runs, and it is the only account a first deposit can name.
 */
const OWN_ACCOUNT_INDEX = 281_474_976_710_655;
/** `changePubKey(uint48,uint8,bytes)`. */
const CHANGE_PUB_KEY_SELECTOR = '17010c68';

const isHex = (value: unknown, length: number, prefixed = false): value is string =>
    typeof value === 'string' &&
    new RegExp(`^${prefixed ? '0x' : ''}[0-9a-fA-F]{${length}}$`).test(value);

/** `undefined` for a key or a slot Lighter would not take. */
export const perpsKeyRegistration = (
    apiKeyIndex: number,
    publicKey: string
): PerpsKeyRegistration | undefined => {
    const lowercased = publicKey.toLowerCase();
    const hex = lowercased.startsWith('0x') ? lowercased.slice(2) : lowercased;
    // 255 is Lighter's "all keys" sentinel, not a slot.
    if (!Number.isInteger(apiKeyIndex) || apiKeyIndex < 0 || apiKeyIndex > 254) return undefined;
    return isHex(hex, 80) ? { apiKeyIndex, publicKey: `0x${hex}` } : undefined;
};

export const keyRegistrationRequest = (registration: PerpsKeyRegistration): ChangePubKey => ({
    accountIndex: OWN_ACCOUNT_INDEX,
    apiKeyIndex: registration.apiKeyIndex,
    pubKey: registration.publicKey
});

const word = (value: number): string => value.toString(16).padStart(64, '0');

/** The call into Lighter's `changePubKey` contract that registers the key, as the owner makes it. */
export const keyRegistrationCalldata = (registration: PerpsKeyRegistration): string =>
    `0x${CHANGE_PUB_KEY_SELECTOR}${word(OWN_ACCOUNT_INDEX)}${word(registration.apiKeyIndex)}${word(
        0x60
    )}${word(40)}${registration.publicKey.slice(2)}${'0'.repeat(48)}`;

/**
 * A quote that registers the key on a route the aggregator fills: priced as
 * the deposit will be, with nothing to send yet. Its operation is what the
 * owner signs ahead: the delegate's `Execute` over the one `changePubKey`
 * call, and the EIP-7702 delegation it runs under. Both go back with the same
 * request for the quote that is sent. Paid from Ethereum, that quote's payment
 * carries the delegation instead, so the preview is `Execute` alone.
 */
export interface PerpsKeyRegistrationPreview {
    readonly quoteId: string;
    readonly expiresAtMs: number;
    readonly sourceAsset: PerpsFundingAssetId;
    readonly sourceAmountUnits: bigint;
    readonly sender: string;
    readonly beneficiary: string;
    readonly depositAmountUnits: bigint;
    readonly registration: PerpsKeyRegistration;
    readonly operationId: string;
    /** The documents to sign, as the JSON the signer parses. */
    readonly payloadsJson: string;
    readonly delegationPayloadId?: string;
    readonly executePayloadId: string;
    /** The signed block the preview was read against; the quote signed for it answers to the same one. */
    readonly security: PerpsSecurityConfig;
    readonly estimatedDurationSeconds?: number;
    readonly providerFees?: PerpsDepositProviderFees;
}

type RawRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is RawRecord =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const malformed = (detail: string) =>
    new PerpsDepositQuoteError('malformedKeyRegistration', detail);

/**
 * `Execute(bytes32 mode,Call[] calls,uint256 nonce,uint256 deadline)` and
 * `Call(address target,uint256 value,bytes data)`: the types the delegate
 * checks the signature against. Anything else would have the owner sign a
 * different digest.
 */
const EXECUTE_TYPES: Record<string, readonly (readonly [string, string])[]> = {
    Execute: [
        ['mode', 'bytes32'],
        ['calls', 'Call[]'],
        ['nonce', 'uint256'],
        ['deadline', 'uint256']
    ],
    Call: [
        ['target', 'address'],
        ['value', 'uint256'],
        ['data', 'bytes']
    ]
};
/** The domain's own type, when the document spells it rather than leaving it implied. */
const DOMAIN_TYPE: readonly (readonly [string, string])[] = [
    ['name', 'string'],
    ['version', 'string'],
    ['chainId', 'uint256'],
    ['verifyingContract', 'address'],
    ['salt', 'bytes32']
];
/**
 * ERC-7821 single batch with `opData`: the mode in which the delegate runs
 * calls signed by the account for someone else to submit.
 */
const SIGNED_BATCH_MODE = '0x0100000000007821000100000000000000000000000000000000000000000000';
/** The delegate keeps a signature valid for at most a day. */
const LONGEST_EXECUTE_DEADLINE_MS = 24 * 60 * 60 * 1000;

const sameFields = (declared: unknown, expected: readonly (readonly [string, string])[]) =>
    Array.isArray(declared) &&
    declared.length === expected.length &&
    declared.every(
        (field, index) =>
            isRecord(field) &&
            Object.keys(field).length === 2 &&
            field.name === expected[index][0] &&
            field.type === expected[index][1]
    );

const digits = (value: unknown): bigint | undefined =>
    typeof value === 'string' && /^[0-9]+$/.test(value) ? BigInt(value) : undefined;

/** Reads the `Execute` document down to what is signed: one delegate, one call, this key. */
const checkExecute = (
    document: unknown,
    owner: string,
    registration: PerpsKeyRegistration,
    security: PerpsSecurityConfig,
    nowMs: number
): void => {
    if (!isRecord(document) || !isRecord(document.types)) throw malformed('execute document');
    const { EIP712Domain: domainType, ...types } = document.types;
    if (domainType !== undefined && !sameFields(domainType, DOMAIN_TYPE)) {
        throw malformed('execute domain type');
    }
    if (
        document.primaryType !== 'Execute' ||
        Object.keys(types).length !== Object.keys(EXECUTE_TYPES).length ||
        !Object.entries(EXECUTE_TYPES).every(([name, fields]) => sameFields(types[name], fields))
    ) {
        throw malformed('execute types');
    }

    const { domain, message } = document;
    const salt = `0x${'0'.repeat(24)}${security.hermesDelegate.slice(2)}`;
    if (
        !isRecord(domain) ||
        domain.name !== 'Hermes' ||
        domain.version !== 'v1.0.0' ||
        domain.chainId !== 1 ||
        typeof domain.verifyingContract !== 'string' ||
        domain.verifyingContract.toLowerCase() !== owner.toLowerCase() ||
        typeof domain.salt !== 'string' ||
        domain.salt.toLowerCase() !== salt
    ) {
        throw malformed('execute domain');
    }

    const calls = isRecord(message) ? message.calls : undefined;
    const call: unknown = Array.isArray(calls) && calls.length === 1 ? calls[0] : undefined;
    if (
        !isRecord(message) ||
        typeof message.mode !== 'string' ||
        message.mode.toLowerCase() !== SIGNED_BATCH_MODE ||
        !isRecord(call) ||
        typeof call.target !== 'string' ||
        call.target.toLowerCase() !== security.changePubKeyContract ||
        call.value !== '0' ||
        typeof call.data !== 'string' ||
        call.data.toLowerCase() !== keyRegistrationCalldata(registration)
    ) {
        throw malformed('execute call');
    }
    const deadline = digits(message.deadline);
    if (
        digits(message.nonce) === undefined ||
        deadline === undefined ||
        deadline * 1000n <= BigInt(Math.floor(nowMs)) ||
        deadline * 1000n > BigInt(Math.floor(nowMs) + LONGEST_EXECUTE_DEADLINE_MS)
    ) {
        throw malformed('execute nonce or deadline');
    }
};

/**
 * Refuses a preview the wallet must not sign. The delegation outlives the
 * deposit (the address runs the delegate's code until it authorizes another)
 * and `Execute` lets anyone holding it run its calls as the account, so both
 * are read down to what is signed: the one delegate the backend signed in
 * `security`, and the one call that registers this key. `rawPayloads` is the
 * payload array of the response body; the signer is given the same array.
 */
export const readPerpsKeyRegistrationPreview = (args: {
    quote: DepositQuote;
    rawPayloads: unknown;
    request: DepositQuoteRequest;
    registration: PerpsKeyRegistration;
    /** The signed block the delegate and the `changePubKey` contract are read from. */
    security: PerpsSecurityConfig;
    nowMs: number;
}): PerpsKeyRegistrationPreview => {
    const { quote, request, registration, security } = args;
    const checked = perpsDepositTermsOf(quote, request, args.nowMs);
    if (!quote.preview) throw new PerpsDepositQuoteError('unexpectedPreview');
    if (!security.hermesDelegateChains.has('eth')) throw malformed('hermes_delegate.chains');

    // Paid from Ethereum, the payment would spend the nonce a delegation
    // signed ahead is for, so the payment delegates the address itself. The
    // direct route registers in its own batch and has no preview.
    const ethereumSource = checked.sourceAsset.network === 'eth';
    if (
        ethereumSource &&
        (checked.sourceAsset.raw.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID ||
            !sameFundingAddress(request.senderAddress, request.destinationAddress))
    ) {
        throw malformed('preview for an Ethereum source');
    }

    const payloads = Array.isArray(args.rawPayloads) ? args.rawPayloads : [];
    const onEthereum = payloads.every(
        payload =>
            isRecord(payload) &&
            typeof payload.id === 'string' &&
            payload.version === 1 &&
            fundingNetworkOfChainId(String(payload.chain_id)) === 'eth' &&
            isRecord(payload.meta)
    );
    const ofType = (type: string) =>
        (payloads as RawRecord[]).filter(payload => payload.type === type);
    const authorizations = ofType('eip7702/authorization');
    const executes = ofType('eip7821/hermes/delegate');
    if (
        !quote.operation?.id ||
        !onEthereum ||
        payloads.length !== (ethereumSource ? 1 : 2) ||
        authorizations.length !== (ethereumSource ? 0 : 1) ||
        executes.length !== 1
    ) {
        throw malformed('payloads');
    }

    const authorization = authorizations[0]?.meta as RawRecord | undefined;
    if (
        authorization &&
        (authorization.chainId !== 1 ||
            typeof authorization.address !== 'string' ||
            authorization.address.toLowerCase() !== security.hermesDelegate ||
            typeof authorization.nonce !== 'number' ||
            !Number.isSafeInteger(authorization.nonce) ||
            authorization.nonce < 0)
    ) {
        throw malformed('authorization');
    }
    checkExecute(
        (executes[0].meta as RawRecord).data,
        request.destinationAddress,
        registration,
        security,
        args.nowMs
    );

    return {
        quoteId: quote.quoteId,
        expiresAtMs: quote.expiresAt.getTime(),
        sourceAsset: checked.sourceAsset,
        sourceAmountUnits: checked.budget,
        sender: request.senderAddress,
        beneficiary: request.destinationAddress,
        depositAmountUnits: checked.expected,
        registration,
        operationId: quote.operation.id,
        payloadsJson: JSON.stringify(payloads),
        delegationPayloadId: authorizations[0]?.id as string | undefined,
        executePayloadId: executes[0].id as string,
        security,
        estimatedDurationSeconds: quote.estimatedDurationSeconds,
        providerFees: perpsDepositProviderFeesOf(quote)
    };
};

const signedData = (signed: Record<string, string>, payloadId: string): unknown => {
    try {
        const envelope: unknown = JSON.parse(signed[payloadId]);
        if (!isRecord(envelope) || envelope.payload_id !== payloadId || !isRecord(envelope.meta)) {
            return undefined;
        }
        return envelope.meta.data;
    } catch {
        return undefined;
    }
};

/**
 * The preview's operation, signed, as the next quote takes it beside the
 * registration. `signed` is the signer's output by payload id; only the
 * signatures are taken from it, once their shape is checked.
 */
export const signedKeyRegistrationOperation = (
    preview: PerpsKeyRegistrationPreview,
    signed: Record<string, string>
): SignedOperation => {
    const payloads: SignedPayload[] = [];
    const base = { chainId: 'eth/mainnet', version: 1 };
    if (preview.delegationPayloadId) {
        const data = signedData(signed, preview.delegationPayloadId);
        if (
            !isRecord(data) ||
            (data.y_parity !== 0 && data.y_parity !== 1) ||
            !isHex(data.r, 64, true) ||
            !isHex(data.s, 64, true)
        ) {
            throw malformed('authorization signature');
        }
        payloads.push({
            ...base,
            type: 'eip7702/authorization/signed',
            payloadId: preview.delegationPayloadId,
            meta: { data: { yParity: data.y_parity, r: data.r, s: data.s } }
        });
    }
    const execute = signedData(signed, preview.executePayloadId);
    if (!isHex(execute, 130, true)) throw malformed('execute signature');
    payloads.push({
        ...base,
        type: 'eip7821/hermes/delegate/signed',
        payloadId: preview.executePayloadId,
        meta: { data: execute }
    });
    return { id: preview.operationId, payloads };
};
