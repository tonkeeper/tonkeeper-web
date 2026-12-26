/** Explicitly namespaced Keeper-only Bitcoin message-proof provider. */
interface BitcoinTransport {
    send<T>(method: string, ...params: unknown[]): Promise<T>;
}

export interface BitcoinMessageParams {
    address: string;
    message: string;
    protocol: 'bip322';
}

export class KeeperBitcoinProvider {
    readonly isTonkeeper = true;
    private readonly transport: BitcoinTransport;

    constructor(transport: BitcoinTransport) {
        this.transport = transport;
    }

    connect = () => this.transport.send<{ address: string }>('bitcoin_connect');

    signMessage = (params: BitcoinMessageParams) =>
        this.transport.send<{ address: string; signature: string }>('bitcoin_signMessage', params);
}
