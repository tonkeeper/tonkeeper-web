import { Address, Cell } from '@ton/core';

import { TRON_USDT_ASSET } from '../../../entries/crypto/asset/constants';
import { tronAddressFromEvmHex } from '../../tron-blockchain/tron-transaction';
import type { PerpsRelayRouter, PerpsSecurityConfig } from '../perpsSecurityConfig';
import {
    addressOfWord,
    checkBridgeTransfer,
    checkGatewayCall,
    checkKeyRegistrationCall,
    depositCallOf,
    normalizedFundingAddress,
    PerpsDepositCalldataError,
    readDepositApproval,
    readDepositBatch,
    uintOfWord
} from './perpsDepositCalldata';
import { PerpsDepositQuote, PerpsDepositQuotePayload } from './perpsDepositQuote';
import { PERPS_USDC_ETHEREUM_ASSET_ID, PERPS_USDC_SOURCE_ASSET_IDS } from './perpsFundingAssetId';

/** `depositErc20(address depositor,address token,uint256 amount,bytes32 id)` on the aggregator's depository. */
/** `transfer(address,uint256)` as the Tron payload carries it: no 0x41 prefix on the address word. */
const TRC20_TRANSFER_DATA = /^0xa9059cbb0{24}([0-9a-f]{40})([0-9a-f]{64})$/i;

const DEPOSIT_ERC20_SELECTOR = 'e8017952';
/** `depositNative(address depositor,bytes32 id)`. */
const DEPOSIT_NATIVE_SELECTOR = '49290c1c';
/** `transferAndMulticall(address[] tokens,uint256[] amounts,…)` on the aggregator's approval proxy. */
const TRANSFER_AND_MULTICALL_SELECTOR = 'f9e4bab4';
const TRANSFER_AND_MULTICALL_HEAD_WORDS = 6;

/**
 * How far under the amount an aggregator's payment may be. The aggregator
 * sizes the payment into the budget after its own costs, and a first deposit
 * that registers the key pays for that call too.
 */
const MAX_SHORTFALL_BPS = 300n;

const refusal = (detail: string) => new PerpsDepositCalldataError('unexpectedPayment', detail);

const fitsBudget = (sent: bigint | undefined, budget: bigint): sent is bigint =>
    sent !== undefined &&
    sent > 0n &&
    sent <= budget &&
    sent * 10_000n >= budget * (10_000n - MAX_SHORTFALL_BPS);

/** The text of a one-cell comment body: a zero opcode, then UTF-8, with no continuation cell. */
const textComment = (body: string | undefined): string | undefined => {
    if (!body) return undefined;
    try {
        const cell = Cell.fromBase64(body);
        if (cell.refs.length !== 0) return undefined;
        const slice = cell.beginParse();
        if (slice.remainingBits < 32 || slice.remainingBits % 8 !== 0) return undefined;
        if (slice.loadUint(32) !== 0) return undefined;
        return slice.loadBuffer(slice.remainingBits / 8).toString('utf8');
    } catch {
        return undefined;
    }
};

/**
 * A deposit from TON is one message to the aggregator's TON depository, the
 * backend signed, carrying the budget and the order id as its comment.
 */
/** `transfer#0f8a7ea5`, the jetton wallet's transfer opcode. */
const JETTON_TRANSFER_OP = 0x0f8a7ea5;

/** The opcode of the order an Omniston escrow reads from the transfer's forward payload. */
const ESCROW_ORDER_OP = 0xc0a5f0d9;

/** The order's quote id and flag, ahead of its refund address. */
const ESCROW_ORDER_SKIPPED_BITS = 256 + 1;

/** The most TON the transfer message may carry for its own gas and the escrow's. */
const MAX_TON_SWAP_GAS_UNITS = 1_000_000_000n;

/**
 * USD₮ from TON goes through Omniston: one jetton transfer from the sender's
 * own jetton wallet to an escrow the backend signed. The escrow acts on the
 * order in the forward payload, so the order's refund address is held to the
 * sender along with the amount, the gas and where the excess comes back.
 */
const readTonSwapDeposit = (
    quote: PerpsDepositQuote,
    jettonWallet: string | undefined,
    security: PerpsSecurityConfig | undefined
): bigint => {
    const escrows = security?.tonOmnistonEscrows;
    if (!escrows || escrows.size === 0) throw refusal('ton omniston escrow');
    let ownWallet: string;
    try {
        ownWallet = Address.parse(jettonWallet ?? '').toRawString();
    } catch {
        throw refusal('ton jetton wallet');
    }
    if (quote.sourceAsset.tokenAddress === undefined) throw refusal('ton swap source');
    let sender: Address;
    try {
        sender = Address.parse(quote.sender);
    } catch {
        throw refusal('ton sender');
    }
    const [message] = quote.payloads;
    if (
        quote.payloads.length !== 1 ||
        message.kind !== 'main' ||
        message.delegation ||
        message.valueUnits === undefined
    ) {
        throw refusal('ton payloads');
    }
    const attached = message.valueUnits;
    if (attached <= 0n || attached > MAX_TON_SWAP_GAS_UNITS) throw refusal('ton gas');
    try {
        if (Address.parse(message.to).toRawString() !== ownWallet) {
            throw refusal('ton jetton wallet');
        }
        const body = Cell.fromBase64(message.data ?? '').beginParse();
        if (body.loadUint(32) !== JETTON_TRANSFER_OP) throw refusal('ton body');
        body.loadUintBig(64);
        const sent = body.loadCoins();
        if (sent !== quote.sourceAmountUnits) throw refusal('ton amount');
        if (!escrows.has(body.loadAddress().toRawString())) throw refusal('ton omniston escrow');
        if (!body.loadMaybeAddress()?.equals(sender)) throw refusal('ton response address');
        if (body.loadMaybeRef()) throw refusal('ton body');
        const forward = body.loadCoins();
        if (forward <= 0n || forward > attached) throw refusal('ton gas');
        if (!body.loadBit()) throw refusal('ton order');
        const order = body.loadRef().beginParse();
        if (order.loadUint(32) !== ESCROW_ORDER_OP) throw refusal('ton order');
        order.skip(ESCROW_ORDER_SKIPPED_BITS);
        if (!order.loadMaybeAddress()?.equals(sender)) throw refusal('ton refund address');
        return sent;
    } catch (error) {
        if (error instanceof PerpsDepositCalldataError) throw error;
        throw refusal('ton body');
    }
};

const readTonDeposit = (
    quote: PerpsDepositQuote,
    security: PerpsSecurityConfig | undefined,
    jettonWallet: string | undefined
) => {
    if (quote.provider === 'omniston') return readTonSwapDeposit(quote, jettonWallet, security);
    if (quote.provider !== 'relay') throw refusal('ton provider');
    if (quote.sourceAsset.tokenAddress !== undefined) throw refusal('ton relay source');
    const depositories = security?.relayTonDepositories;
    if (!depositories || depositories.size === 0) throw refusal('ton relay depository');
    const [message] = quote.payloads;
    if (quote.payloads.length !== 1 || message.kind !== 'main') throw refusal('ton payloads');
    let destination: string;
    try {
        destination = Address.parse(message.to).toRawString();
    } catch {
        throw refusal('ton destination');
    }
    if (!depositories.has(destination)) throw refusal('ton destination');
    if (!fitsBudget(message.valueUnits, quote.sourceAmountUnits)) throw refusal('ton value');
    if (!/^0x[0-9a-fA-F]{64}$/.test(textComment(message.data) ?? '')) throw refusal('ton body');
    return message.valueUnits;
};

const split = (calls: PerpsDepositQuotePayload[]) => {
    if (calls.length === 1) return { approval: undefined, payment: calls[0] };
    if (calls.length === 2) return { approval: calls[0], payment: calls[1] };
    throw refusal('calls');
};

const evmCallsOf = (payloads: readonly PerpsDepositQuotePayload[]) =>
    payloads.flatMap(payload => {
        if (payload.kind === 'batch') return readDepositBatch(payload);
        if (payload.kind === 'prebuilt') throw refusal('payloads');
        return [payload];
    });

const readNativeDeposit = (payment: PerpsDepositQuotePayload, depositor: string): void => {
    const call = depositCallOf(payment);
    if (call.selector !== DEPOSIT_NATIVE_SELECTOR || call.words.length !== 2) {
        throw refusal('deposit');
    }
    if (addressOfWord(call.words[0]) !== depositor) throw refusal('depositor');
};

const readTokenDeposit = (
    payment: PerpsDepositQuotePayload,
    args: { depositor: string; token: string; budget: bigint }
): bigint => {
    const call = depositCallOf(payment);
    if (call.selector !== DEPOSIT_ERC20_SELECTOR || call.words.length !== 4) {
        throw refusal('deposit');
    }
    if (addressOfWord(call.words[0]) !== args.depositor) throw refusal('depositor');
    if (addressOfWord(call.words[1]) !== normalizedFundingAddress(args.token)) {
        throw refusal('token');
    }
    const sent = uintOfWord(call.words[2]);
    if (!fitsBudget(sent, args.budget)) throw refusal('amount');
    return sent;
};

/** The elements of a dynamic array argument, read through its offset, bounds-checked. */
const arrayArgument = (words: string[], argument: number): string[] | undefined => {
    const offset = uintOfWord(words[argument]);
    if (offset === undefined || offset % 32n !== 0n || offset / 32n >= BigInt(words.length)) {
        return undefined;
    }
    const lengthIndex = Number(offset / 32n);
    const length = uintOfWord(words[lengthIndex]);
    if (length === undefined || length > BigInt(words.length - lengthIndex - 1)) return undefined;
    return words.slice(lengthIndex + 1, lengthIndex + 1 + Number(length));
};

/** What the approval proxy is told to pull from the sender: the tokens and their amounts. */
const approvalProxyTransfers = (payment: PerpsDepositQuotePayload) => {
    const call = depositCallOf(payment);
    const tokens = arrayArgument(call.words, 0);
    const amounts = arrayArgument(call.words, 1);
    if (
        call.selector !== TRANSFER_AND_MULTICALL_SELECTOR ||
        call.words.length < TRANSFER_AND_MULTICALL_HEAD_WORDS ||
        !tokens ||
        !amounts
    ) {
        throw refusal('approval proxy call');
    }
    return { tokens, amounts };
};

/**
 * A deposit the aggregator fills from an EVM chain: the coin or the token
 * paid into its depository on that chain, or through one of its routers,
 * each as the backend signed it. The coin goes to a depository or an ERC-20
 * router only: the approval proxy's calls could pass it on anywhere. A token
 * is behind at most one approval of no more than the budget, to the contract
 * that is then paid; the approval proxy is held to what its call says it
 * transfers, and any other router needs that approval.
 */
const readRelayDeposit = (quote: PerpsDepositQuote, security: PerpsSecurityConfig | undefined) => {
    const { sourceAsset, sourceAmountUnits: budget } = quote;
    if (sourceAsset.raw.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID) {
        throw refusal('relay source');
    }
    const depositories: ReadonlySet<string> =
        security?.relayEvmDepositories[sourceAsset.network] ?? new Set();
    const routers: ReadonlyMap<string, PerpsRelayRouter> =
        security?.relayEvmRouters[sourceAsset.network] ?? new Map();
    if (depositories.size === 0 && routers.size === 0) throw refusal('relay depository');
    const { approval, payment } = split(evmCallsOf(quote.payloads));
    const sender = quote.sender.toLowerCase();
    const target = payment.to.toLowerCase();

    if (sourceAsset.tokenAddress === undefined) {
        if (approval) throw refusal('calls');
        if (depositories.has(target)) {
            readNativeDeposit(payment, sender);
        } else if (routers.get(target) !== 'erc20_router') {
            throw refusal('relay target');
        }
        if (!fitsBudget(payment.valueUnits, budget)) throw refusal('value');
        return payment.valueUnits;
    }

    const token = sourceAsset.tokenAddress;
    if (payment.valueUnits !== 0n || target === token.toLowerCase()) {
        throw refusal('relay payment');
    }
    const allowance = approval
        ? readDepositApproval(approval, {
              token,
              spender: target,
              amountUnits: budget,
              exactAmount: false
          })
        : undefined;
    if (depositories.has(target)) {
        return readTokenDeposit(payment, { depositor: sender, token, budget });
    }
    const router = routers.get(target);
    if (router === 'approval_proxy') {
        // The proxy pulls exactly what its call lists: this token alone,
        // within the amount, and no more than an approval sent with it allows.
        const { tokens, amounts } = approvalProxyTransfers(payment);
        const transferred = amounts.length === 1 ? uintOfWord(amounts[0]) : undefined;
        if (
            tokens.length !== 1 ||
            addressOfWord(tokens[0]) !== token.toLowerCase() ||
            !fitsBudget(transferred, budget) ||
            (allowance !== undefined && allowance < transferred)
        ) {
            throw refusal('approval proxy transfer');
        }
        return transferred;
    }
    if (router !== 'erc20_router' && router !== 'relay_receiver') throw refusal('relay target');
    if (allowance === undefined) throw refusal('approve');
    return allowance;
};

/**
 * USD₮ from Tron through Lighter's bridge: one TRC20 transfer of the whole
 * amount to the bridge's deposit address, which the bridge names per quote.
 */
const readTronBridgeDeposit = (quote: PerpsDepositQuote): undefined => {
    const { sourceAsset, payloads } = quote;
    const [transfer] = payloads;
    if (payloads.length !== 1 || transfer.kind !== 'main' || transfer.delegation) {
        throw new PerpsDepositCalldataError('unexpectedPayloads', transfer?.payloadId ?? 'none');
    }
    const decoded = TRC20_TRANSFER_DATA.exec(transfer.data ?? '');
    let recipient: string | undefined;
    try {
        recipient = decoded ? tronAddressFromEvmHex(`0x${decoded[1]}`) : undefined;
    } catch {
        recipient = undefined;
    }
    const safe =
        sourceAsset.tokenAddress === TRON_USDT_ASSET.address &&
        transfer.to === sourceAsset.tokenAddress &&
        (transfer.valueUnits ?? 0n) === 0n &&
        recipient !== undefined &&
        ![quote.sender, sourceAsset.tokenAddress].includes(recipient) &&
        BigInt(`0x${decoded![2]}`) === quote.sourceAmountUnits;
    if (!safe) throw new PerpsDepositCalldataError('unsafeBridgeTransfer', transfer.payloadId);
    return undefined;
};

/** A deposit from Tron: TRX or a token paid into the aggregator's Tron depository, the backend signed. */
const readTronDeposit = (quote: PerpsDepositQuote, security: PerpsSecurityConfig | undefined) => {
    const { sourceAsset, sourceAmountUnits: budget } = quote;
    if (quote.provider !== 'relay') throw refusal('tron provider');
    const depositories = security?.relayTronDepositories;
    if (!depositories || depositories.size === 0) throw refusal('tron relay depository');
    if (quote.payloads.some(payload => payload.kind !== 'main' && payload.kind !== 'approval')) {
        throw refusal('tron payloads');
    }
    const { approval, payment } = split([...quote.payloads]);
    const depository = normalizedFundingAddress(payment.to);
    if (![...depositories].some(known => normalizedFundingAddress(known) === depository)) {
        throw refusal('tron relay target');
    }
    const sender = normalizedFundingAddress(quote.sender);

    if (sourceAsset.tokenAddress === undefined) {
        if (approval) throw refusal('calls');
        readNativeDeposit(payment, sender);
        if (!fitsBudget(payment.valueUnits, budget)) throw refusal('value');
        return payment.valueUnits;
    }
    const token = sourceAsset.tokenAddress;
    if (payment.valueUnits !== 0n) throw refusal('relay payment');
    if (approval) {
        readDepositApproval(approval, {
            token,
            spender: payment.to,
            amountUnits: budget,
            exactAmount: false
        });
    }
    return readTokenDeposit(payment, { depositor: sender, token, budget });
};

/**
 * The calls a direct deposit makes: the gateway call alone, behind one
 * approval, or both folded into one self-call, which registers the key as
 * its third call when the deposit does.
 */
const checkDirectDeposit = (
    quote: PerpsDepositQuote,
    security: PerpsSecurityConfig | undefined,
    keyRegistrationCalldata: string | undefined
): void => {
    const gateway = security?.lighterGateway;
    if (!gateway) throw refusal('lighter gateway');
    const { payloads, sourceAsset, sourceAmountUnits: amountUnits } = quote;
    const unexpected = () =>
        new PerpsDepositCalldataError('unexpectedPayloads', payloads[0]?.payloadId ?? 'none');

    let approval: PerpsDepositQuotePayload | undefined;
    let main: PerpsDepositQuotePayload;
    switch (payloads.map(payload => payload.kind).join(',')) {
        case 'main':
            [main] = payloads;
            break;
        case 'approval,main':
            [approval, main] = payloads;
            break;
        case 'batch': {
            const calls = readDepositBatch(payloads[0]);
            if (calls.length === 3 && keyRegistrationCalldata && security) {
                checkKeyRegistrationCall(calls[2], {
                    contract: security.changePubKeyContract,
                    calldata: keyRegistrationCalldata
                });
            } else if (calls.length !== 2) {
                throw unexpected();
            }
            [approval, main] = calls;
            break;
        }
        default:
            throw unexpected();
    }

    checkGatewayCall(main, { gateway, beneficiary: quote.beneficiary, amountUnits });
    if (!approval) return;
    if (!sourceAsset.tokenAddress) {
        throw new PerpsDepositCalldataError('approvalWithoutToken', approval.payloadId);
    }
    readDepositApproval(approval, {
        token: sourceAsset.tokenAddress,
        spender: gateway,
        amountUnits,
        exactAmount: true
    });
};

/**
 * Holds a quote to the one shape its chain and provider allow, before it is
 * shown or signed. The envelope has already been checked against the request;
 * this reads the bytes that move the money, against the addresses the backend
 * signed in `security`. Without that block only a deposit that names no
 * signed address passes, which is Lighter's bridge alone.
 *
 * `keyRegistrationCalldata` is the `changePubKey` call of the key the request
 * named, for a direct deposit that registers it in its own batch; an
 * aggregator's fill registers the key on Ethereum, under signatures read
 * elsewhere.
 *
 * Answers what the aggregator's depository is paid, when the route has one.
 * Bitcoin is refused: its payment is a prebuilt transaction, and this client
 * cannot read whose coins it spends and where they go.
 */
export const checkPerpsDepositTerms = (
    quote: PerpsDepositQuote,
    args: {
        security: PerpsSecurityConfig | undefined;
        keyRegistrationCalldata?: string;
        /** The sender's wallet of the jetton a TON swap deposit sends. */
        tonJettonWallet?: string;
    }
): bigint | undefined => {
    const { security } = args;
    const { sourceAsset, provider } = quote;
    switch (sourceAsset.network) {
        case 'ton':
            return readTonDeposit(quote, security, args.tonJettonWallet);
        case 'tron':
            return provider === 'funxyz'
                ? readTronBridgeDeposit(quote)
                : readTronDeposit(quote, security);
        case 'btc':
            throw refusal('bitcoin');
        default:
    }
    if (provider === 'relay') return readRelayDeposit(quote, security);
    if (provider === 'funxyz') {
        if (!PERPS_USDC_SOURCE_ASSET_IDS.has(sourceAsset.raw.toLowerCase()))
            throw refusal('bridge source');
        const [transfer] = quote.payloads;
        if (quote.payloads.length !== 1 || transfer.kind !== 'main' || !sourceAsset.tokenAddress) {
            throw new PerpsDepositCalldataError(
                'unexpectedPayloads',
                transfer?.payloadId ?? 'none'
            );
        }
        checkBridgeTransfer(transfer, {
            token: sourceAsset.tokenAddress,
            sender: quote.sender,
            amountUnits: quote.sourceAmountUnits
        });
        return undefined;
    }
    checkDirectDeposit(quote, security, args.keyRegistrationCalldata);
    return undefined;
};
