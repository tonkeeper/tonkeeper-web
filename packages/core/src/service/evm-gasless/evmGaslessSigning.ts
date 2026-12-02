import type { Account } from '@tonkeeper/chainkit';
import { chainkit } from '../../chains/chainkitLoader';
import { unwrap } from '../../chains/result';
import { ChainKitNetwork, chainKitChainOf, getChainKitMediator } from '../chainkit/chainKitClient';
import { GaslessV2Operation, GaslessV2OperationToJSON } from '../../batteryApi';
import type { EvmGaslessCall } from './evmGaslessCall';
import { verifyRelayedOperation } from './evmGaslessVerify';

/** The documents the relayer submits on its own transaction. A `main` payload would be one the wallet pays for. */
export const RELAYED_PAYLOAD_TYPES: ReadonlySet<string> = new Set([
    'eip7702/authorization',
    'eip7821/hermes/delegate'
]);

export interface SignedRelayedOperation {
    id: string;
    payloads: {
        type: string;
        chainId: string;
        payloadId: string;
        meta: { [key: string]: unknown };
    }[];
}

/**
 * ChainKit reads an operation in the relayer's wire format (`chain_id`, not the generated
 * client's `chainId`), so the parsed model goes back through its serializer first.
 */
export const operationWireJson = (operation: GaslessV2Operation): string =>
    JSON.stringify(GaslessV2OperationToJSON(operation));

/**
 * ChainKit hands each signed document back as the relayer's whole signed payload, as JSON text:
 * `{ type: '<type>/signed', chain_id, payload_id, meta }`. It goes to `/gasless/send` as it is.
 */
export const signedPayloadOf = (
    text: string,
    payloadId: string
): SignedRelayedOperation['payloads'][number] => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new Error(`Payload ${payloadId} was not signed: chain-kit returned no JSON`);
    }
    const signed = parsed as Record<string, unknown> | null;
    if (
        !signed ||
        typeof signed.type !== 'string' ||
        !signed.type.endsWith('/signed') ||
        typeof signed.chain_id !== 'string' ||
        signed.payload_id !== payloadId ||
        !signed.meta ||
        typeof signed.meta !== 'object' ||
        Array.isArray(signed.meta)
    ) {
        throw new Error(`Payload ${payloadId} was not signed: unexpected signed payload`);
    }
    return {
        type: signed.type,
        chainId: signed.chain_id,
        payloadId,
        meta: signed.meta as { [key: string]: unknown }
    };
};

/** Whether every payload of `operation` is one the relayer broadcasts itself. */
export const isRelayedOperation = (operation: GaslessV2Operation): boolean =>
    operation.payloads.length > 0 &&
    operation.payloads.every(p => RELAYED_PAYLOAD_TYPES.has(p.type));

/**
 * Signs every payload of the relayer's emulated operation with the wallet's EVM key and returns
 * the envelope `/gasless/send` takes. The relayer pays the chain, so no fee or nonce of the
 * sender's goes into the signatures.
 */
export const signRelayedOperation = async (args: {
    network: ChainKitNetwork;
    operation: GaslessV2Operation;
    /** The calls the user confirmed; the operation is signed only if it carries these and the fee. */
    calls: EvmGaslessCall[];
    feeKind: 'battery' | 'token';
    confirmedFee: bigint;
    /** The relayer's id of the fee asset. */
    feeAssetId: string;
    sender: string;
    mnemonic: string[];
}): Promise<SignedRelayedOperation> => {
    const { operation } = args;
    if (!isRelayedOperation(operation)) {
        throw new Error('The relayer returned a payload the wallet would pay for itself');
    }
    const mediator = await getChainKitMediator(args.network);
    const kit = chainkit();
    const chain = chainKitChainOf(args.network);
    const caip2Id = /^eip155:(\d+)$/.exec(chain.caip2)?.[1];
    if (!caip2Id) throw new Error('The chain is not an EVM chain');
    verifyRelayedOperation({
        operation,
        sender: args.sender,
        chainId: BigInt(caip2Id),
        calls: args.calls,
        feeKind: args.feeKind,
        confirmedFee: args.confirmedFee,
        feeAssetId: args.feeAssetId
    });
    const wallet = kit.CryptoWallet.Companion.fromMnemonic(args.mnemonic.join(' '));
    const coin = kit.Asset.Coin.Companion.of(chain);
    const address = kit.Address.Companion.force(args.sender, chain);
    const account: Account = kit.Account.Companion.owned(
        address,
        coin,
        wallet.getPublicKeyHex(chain),
        wallet.getPublicKeySegWit(chain)
    );
    if (account.addressDisplay.toLowerCase() !== wallet.getAddress(chain).display.toLowerCase()) {
        throw new Error('The relayed operation is not the wallet’s to sign');
    }
    const parsed = kit.Operation.Companion.parseWith(operation.id, operationWireJson(operation));
    const noFee = new kit.Fee.None(coin);
    const payloads: SignedRelayedOperation['payloads'] = [];
    for (const payload of parsed.payloads) {
        const signed = unwrap(await mediator.operation.sign(payload, account, noFee, 0n, wallet));
        payloads.push(signedPayloadOf(signed, payload.id));
    }
    return { id: operation.id, payloads };
};
