import {
    Configuration,
    GaslessApi,
    GaslessV2Config,
    GaslessV2EmulateResponse,
    GaslessV2Estimation,
    GaslessV2Payload,
    GaslessV2SendResponseStatusEnum
} from '../../batteryApi';
import { EvmGaslessCall, evmGaslessPayload } from './evmGaslessCall';

/** The relayer's asset id of Battery charges. */
export const BATTERY_RELAYER_ASSET_ID = 'battery/mainnet';

const EXPIRED_ERROR_CODES: ReadonlySet<string> = new Set([
    'emulation_expired',
    'operation_not_found'
]);
export const ALREADY_SENT_ERROR_CODE = 'already_sent';
/** Refusals the relayer gives before it broadcasts; after any other the transaction may be on chain. */
const PRE_BROADCAST_ERROR_CODES: ReadonlySet<string> = new Set([
    'invalid_signature',
    'payload_mismatch',
    'unsupported_chain',
    'unsupported_asset',
    'unsupported_payload',
    'emulation_failed',
    'route_not_sponsorable',
    'bad_request',
    'unauthorized',
    'insufficient_funds',
    'not_implemented'
]);

export type EvmGaslessFailureKind =
    /** The emulated operation is gone: quote it again. */
    | 'expired'
    /** The relayer refused, and says why in `reason`. */
    | 'rejected'
    /** The emulation priced the fee above the confirmed one; `fee` holds the new price. Nothing was signed. */
    | 'repriced'
    /** `unknown`, `failed` or `already_sent`: the first send may have landed, so it is never repeated. */
    | 'final';

export class EvmGaslessError extends Error {
    override name = 'EvmGaslessError';

    constructor(
        public readonly kind: EvmGaslessFailureKind,
        /** The relayer's own text, kept for the user. */
        public readonly reason: string,
        public readonly code?: string,
        public readonly mayHaveBroadcast = false,
        /** The new fee of a `repriced` error, in the fee asset's smallest unit. */
        public readonly fee?: bigint
    ) {
        super(reason);
        Object.setPrototypeOf(this, EvmGaslessError.prototype);
    }
}

export interface EvmGaslessEstimate {
    assetId: string;
    symbol: string;
    name: string;
    decimals: number;
    image?: string;
    /** Fee in the smallest unit of the asset; battery charges for the battery. */
    fee: bigint;
    /** False when the sender cannot afford the fee in this asset, as the relayer sees it. */
    available: boolean;
    isBattery: boolean;
}

export interface EvmGaslessEmulation {
    assetId: string;
    fee: bigint;
    expiresAt: Date;
    operation: GaslessV2EmulateResponse['operation'];
}

const parseFeeAmount = (estimation: GaslessV2Estimation): bigint | undefined => {
    const { fee } = estimation;
    if (!fee || fee.type !== 'value' || !fee.data.amount || !/^\d+$/.test(fee.data.amount)) {
        return undefined;
    }
    return BigInt(fee.data.amount);
};

export const estimatesOf = (estimations: GaslessV2Estimation[]): EvmGaslessEstimate[] =>
    estimations.flatMap(estimation => {
        const fee = parseFeeAmount(estimation);
        if (fee === undefined) return [];
        const { asset } = estimation;
        return [
            {
                assetId: asset.id,
                symbol: asset.symbol,
                name: asset.name,
                decimals: asset.decimals,
                image: asset.image,
                fee,
                available: estimation.available,
                isBattery: asset.id === BATTERY_RELAYER_ASSET_ID
            }
        ];
    });

/** One asset's fee over a list of payloads priced one at a time; an asset not priced for every payload is left out. */
const sumEstimates = (perPayload: EvmGaslessEstimate[][]): EvmGaslessEstimate[] => {
    const [first, ...rest] = perPayload;
    if (!first) return [];
    return first.flatMap(estimate => {
        const same = rest.map(list => list.find(e => e.assetId === estimate.assetId));
        if (same.some(e => !e)) return [];
        return [
            {
                ...estimate,
                fee: same.reduce((sum, e) => sum + e!.fee, estimate.fee),
                available: estimate.available && same.every(e => e!.available)
            }
        ];
    });
};

const readError = async (
    error: unknown
): Promise<{ code: string; message: string } | undefined> => {
    const response = (error as { response?: Response } | null)?.response;
    if (!response || typeof response.json !== 'function') return undefined;
    try {
        const body = await response.clone().json();
        const detail = body?.error ?? body;
        if (typeof detail?.code === 'string') {
            return { code: detail.code, message: String(detail.message ?? detail.code) };
        }
    } catch {
        // A body that is not the relayer's error shape leaves the transport error as it is.
    }
    return undefined;
};

/** A refusal before anything was signed: the relayer's reason is kept, and nothing can have been sent. */
const refusalOf = async (error: unknown): Promise<unknown> => {
    const detail = await readError(error);
    if (!detail) return error;
    if (EXPIRED_ERROR_CODES.has(detail.code)) {
        return new EvmGaslessError('expired', detail.message, detail.code);
    }
    return new EvmGaslessError('rejected', detail.message, detail.code);
};

/**
 * The battery's gasless 2.0 relayer. A refusal keeps the relayer's own code and message as the
 * error's `reason`; the answers that leave a send possibly broadcast are final.
 */
export class EvmGaslessRelayer {
    private readonly api: GaslessApi;

    constructor(configuration: Configuration) {
        this.api = new GaslessApi(configuration);
    }

    config(): Promise<GaslessV2Config> {
        return this.api.gaslessBatteryConfig();
    }

    estimate(call: EvmGaslessCall): Promise<EvmGaslessEstimate[]> {
        return this.estimatePayload(call.chainId, call.sender, evmGaslessPayload(call));
    }

    async estimatePayload(
        chainId: string,
        sender: string,
        payload: GaslessV2Payload
    ): Promise<EvmGaslessEstimate[]> {
        try {
            const response = await this.api.gaslessEstimate({
                gaslessV2EstimateRequest: { chainId, senderAddress: sender, payload }
            });
            return estimatesOf(response.estimations);
        } catch (error) {
            throw await refusalOf(error);
        }
    }

    /**
     * The fee of a batch, as the native apps price it. The first call lists the assets that can
     * pay. A later call can depend on the ones before it, as a swap does on its approval, and
     * reverts when priced alone, so the fee of each asset that can pay comes from emulating the
     * whole batch. An asset whose emulation fails is left out.
     */
    async estimateBatch(calls: EvmGaslessCall[]): Promise<EvmGaslessEstimate[]> {
        const [first] = calls;
        if (!first) return [];
        const listed = await this.estimate(first);
        if (calls.length === 1) return listed;
        const priced = await Promise.all(
            listed.map(async (estimate): Promise<EvmGaslessEstimate | undefined> => {
                if (!estimate.available) return estimate;
                try {
                    return { ...estimate, fee: (await this.emulate(calls, estimate.assetId)).fee };
                } catch {
                    return undefined;
                }
            })
        );
        return priced.filter((e): e is EvmGaslessEstimate => e !== undefined);
    }

    /** The fee of a swap's payloads on a chain the relayer builds the transactions of: summed as a batch. */
    async estimatePayloads(
        chainId: string,
        sender: string,
        payloads: GaslessV2Payload[]
    ): Promise<EvmGaslessEstimate[]> {
        return sumEstimates(
            await Promise.all(
                payloads.map(payload => this.estimatePayload(chainId, sender, payload))
            )
        );
    }

    async emulate(calls: EvmGaslessCall[], assetId: string): Promise<EvmGaslessEmulation> {
        const [first] = calls;
        if (
            !first ||
            calls.some(
                c =>
                    c.chainId !== first.chainId ||
                    c.sender !== first.sender ||
                    c.kind !== first.kind
            )
        ) {
            throw new EvmGaslessError(
                'rejected',
                `${calls.length} calls are not one sender's batch`
            );
        }
        return this.emulatePayloads({
            chainId: first.chainId,
            sender: first.sender,
            type: first.kind,
            payloads: calls.map((call, i) =>
                evmGaslessPayload(call, `p_${String(i + 1).padStart(2, '0')}`)
            ),
            assetId
        });
    }

    async emulatePayloads(args: {
        chainId: string;
        sender: string;
        type: string;
        payloads: GaslessV2Payload[];
        assetId: string;
    }): Promise<EvmGaslessEmulation> {
        const { assetId } = args;
        let response;
        try {
            response = await this.api.gaslessEmulate({
                gaslessV2EmulateRequest: {
                    chainId: args.chainId,
                    senderAddress: args.sender,
                    type: args.type,
                    gaslessAsset: assetId,
                    payloads: args.payloads
                }
            });
        } catch (error) {
            throw await refusalOf(error);
        }
        if (response.assetId !== assetId) {
            throw new EvmGaslessError(
                'rejected',
                `emulated in ${response.assetId}, asked for ${assetId}`
            );
        }
        const amount = response.fee.type === 'value' ? response.fee.data.amount : undefined;
        if (!amount || !/^\d+$/.test(amount)) {
            throw new EvmGaslessError('rejected', 'emulation fee is not a value');
        }
        return {
            assetId,
            fee: BigInt(amount),
            expiresAt: response.expiresAt,
            operation: response.operation
        };
    }

    /**
     * Hands the signed operation to the relayer; resolves with the hash of the transaction it
     * broadcast, when it names one. `unknown`, `failed` and `already_sent` end the flow: the send
     * may have landed, so it is not repeated. So does any failure that carries no known
     * pre-broadcast refusal: a dropped connection, a 5xx answer, a body that does not parse.
     */
    async send(signedOperation: {
        id: string;
        payloads: {
            type: string;
            chainId: string;
            payloadId: string;
            meta: { [key: string]: unknown };
        }[];
    }): Promise<string | undefined> {
        let response;
        try {
            response = await this.api.gaslessSend({
                gaslessV2SendRequest: { operation: signedOperation }
            });
        } catch (error) {
            const detail = await readError(error);
            if (!detail) {
                throw new EvmGaslessError(
                    'final',
                    'The relayer did not confirm the transfer. It may have been sent: check the history.',
                    undefined,
                    true
                );
            }
            if (detail.code === ALREADY_SENT_ERROR_CODE) {
                throw new EvmGaslessError('final', detail.message, detail.code, true);
            }
            if (EXPIRED_ERROR_CODES.has(detail.code)) {
                throw new EvmGaslessError('expired', detail.message, detail.code);
            }
            throw new EvmGaslessError(
                'rejected',
                detail.message,
                detail.code,
                !PRE_BROADCAST_ERROR_CODES.has(detail.code)
            );
        }
        switch (response.status) {
            case GaslessV2SendResponseStatusEnum.Ok:
                return response.txHash || undefined;
            case GaslessV2SendResponseStatusEnum.Failed:
                throw new EvmGaslessError(
                    'final',
                    `relayer answered failed to ${response.operationId}`,
                    'failed',
                    true
                );
            default:
                throw new EvmGaslessError(
                    'final',
                    `relayer answered an unknown status to ${response.operationId}`,
                    'unknown',
                    true
                );
        }
    }
}
