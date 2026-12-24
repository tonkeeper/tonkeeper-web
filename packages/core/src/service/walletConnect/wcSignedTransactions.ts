import { IStorage } from '../../Storage';
import { AppKey } from '../../Keys';
import type { EvmSignedTransaction } from '../chainkit/evmBroadcast';
import type { WalletConnectRequestPayload } from './wcRequestTypes';

type RequestRef = { topic: string; id: number };

type Journal = Record<string, EvmSignedTransaction & { fingerprint: string }>;

type SendRequest = Extract<WalletConnectRequestPayload, { kind: 'eth_sendTransaction' }>;

const keyOf = ({ topic, id }: RequestRef) => `${topic}:${id}`;

/**
 * A request id is chosen by the dApp, so it alone does not say which payment was signed.
 * The fields are the dApp's raw JSON: some dApps send numbers instead of hex strings.
 */
const fingerprintOf = ({ network, transaction }: SendRequest): string =>
    JSON.stringify(
        [
            network,
            transaction.from,
            transaction.to,
            transaction.value,
            transaction.data,
            transaction.nonce,
            transaction.gas,
            transaction.gasLimit,
            transaction.gasPrice,
            transaction.maxFeePerGas,
            transaction.maxPriorityFeePerGas
        ].map((field: unknown) =>
            field === undefined || field === null ? null : String(field).toLowerCase()
        )
    );

/**
 * Signed transactions of WalletConnect requests the dApp has no answer to yet.
 * A request that comes back, after a reload or a failed answer, sends these
 * bytes and is not signed again.
 */
export const wcSignedTransactions = (storage: IStorage) => {
    const read = async (): Promise<Journal> =>
        (await storage.get<Journal>(AppKey.WALLET_CONNECT_SIGNED_TRANSACTIONS)) ?? {};

    return {
        async get(request: WalletConnectRequestPayload): Promise<EvmSignedTransaction | undefined> {
            if (request.kind !== 'eth_sendTransaction') {
                return undefined;
            }
            const entry = (await read())[keyOf(request)];
            return entry && entry.fingerprint === fingerprintOf(request)
                ? { raw: entry.raw, hash: entry.hash }
                : undefined;
        },
        async set(request: SendRequest, signed: EvmSignedTransaction): Promise<void> {
            await storage.set(AppKey.WALLET_CONNECT_SIGNED_TRANSACTIONS, {
                ...(await read()),
                [keyOf(request)]: { ...signed, fingerprint: fingerprintOf(request) }
            });
        },
        async delete(request: RequestRef): Promise<void> {
            const { [keyOf(request)]: _, ...rest } = await read();
            await storage.set(AppKey.WALLET_CONNECT_SIGNED_TRANSACTIONS, rest);
        }
    };
};
