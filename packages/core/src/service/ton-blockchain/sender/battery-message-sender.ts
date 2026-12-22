import { walletContractFromState } from '../../wallet/contractService';
import { WalletContractV5R1 } from '@ton/ton/dist/wallets/WalletContractV5R1';
import { CellSigner } from '../../../entries/signer';
import { WalletOutgoingMessage } from '../encoder/types';
import { TonWalletStandard, WalletVersion } from '../../../entries/wallet';
import { APIConfig } from '../../../entries/apis';
import { ISender } from './ISender';
import { externalMessage, getServerTime, getWalletSeqNo } from '../utils';
import { Configuration, DefaultApi, EmulationApi } from '../../../batteryApi';
import BigNumber from 'bignumber.js';
import { AssetAmount } from '../../../entries/crypto/asset/asset-amount';
import { TON_ASSET } from '../../../entries/crypto/asset/constants';
import { TonEstimation } from '../../../entries/send';
import { NotEnoughBatteryBalanceError } from '../../../errors/NotEnoughBatteryBalanceError';
import { broadcastRequestError } from '../../../utils/broadcastOutcome';
import { rememberRelayerMessageHash } from './sent-message-hash';

const isHeaderFalse = (headers: Headers, name: string) =>
    headers.get(name)?.toLowerCase() === 'false';

/** Far above any real gas excess; a larger value is a broken header, not a refund to show. */
const MAX_EXCESS_TON = new BigNumber(10);

export class BatteryMessageSender implements ISender {
    constructor(
        private batteryConfig: {
            messageTtl: number;
            excessAddress: string;
            authToken: string;
            batteryUnitTonRate: BigNumber;
        },
        private api: {
            tonApi: APIConfig;
            batteryApi: Configuration;
        },
        private readonly wallet: TonWalletStandard,
        private readonly signer: CellSigner
    ) {}

    public get excessAddress() {
        return this.batteryConfig.excessAddress;
    }

    public async send(outgoing: WalletOutgoingMessage) {
        const external = await this.toExternal(outgoing);

        try {
            const response = await new DefaultApi(this.api.batteryApi).sendMessageRaw({
                xTonConnectAuth: this.batteryConfig.authToken,
                sendMessageRequest: {
                    boc: external.toBoc().toString('base64')
                }
            });
            rememberRelayerMessageHash(external, response);
        } catch (e) {
            throw await broadcastRequestError(e);
        }

        return external;
    }

    public async estimate(outgoing: WalletOutgoingMessage) {
        const external = await this.toExternal(outgoing);

        const response = await new EmulationApi(this.api.batteryApi).emulateMessageToWalletRaw({
            xTonConnectAuth: this.batteryConfig.authToken,
            emulateMessageToWalletRequest: {
                boc: external.toBoc().toString('base64')
            },
            enableValidation: true
        });
        if (isHeaderFalse(response.raw.headers, 'Allowed-By-Battery')) {
            throw new NotEnoughBatteryBalanceError('Not enough battery balance');
        }
        if (isHeaderFalse(response.raw.headers, 'Supported-By-Battery')) {
            throw new NotEnoughBatteryBalanceError('Battery does not support this transaction');
        }
        // A refused transfer is answered with an empty body. A browser page can't
        // read the headers of a cross-origin answer, so the empty body is the refusal there.
        if (!(await response.raw.clone().text()).trim()) {
            throw new NotEnoughBatteryBalanceError('Not enough battery balance');
        }

        const result = await response.value();

        const extra = new AssetAmount({
            asset: TON_ASSET,
            weiAmount: Math.abs(result.event.extra)
        });

        const excessCharges = this.excessCharges(response.raw.headers);

        return {
            fee: {
                type: 'battery' as const,
                charges: this.toCharges(extra.relativeAmount),
                ...(excessCharges > 0 && { excessCharges })
            },
            event: result.event
        } as TonEstimation;
    }

    private toCharges(tonAmount: BigNumber) {
        return tonAmount
            .div(this.batteryConfig.batteryUnitTonRate)
            .integerValue(BigNumber.ROUND_UP)
            .toNumber();
    }

    private excessCharges(headers: Headers) {
        const excessTon = new BigNumber(headers.get('Excess') ?? NaN).shiftedBy(
            -TON_ASSET.decimals
        );
        if (!excessTon.isFinite() || excessTon.lte(0) || excessTon.gt(MAX_EXCESS_TON)) {
            return 0;
        }
        return this.toCharges(excessTon);
    }

    private async toWalletV4External({ messages, sendMode }: WalletOutgoingMessage) {
        const timestamp = await getServerTime(this.api.tonApi);
        const seqno = await getWalletSeqNo(this.api.tonApi, this.wallet.rawAddress);

        const contract = walletContractFromState(this.wallet) as WalletContractV5R1;
        const transfer = await contract.createTransfer({
            seqno,
            signer: this.signer,
            timeout: this.getTTL(timestamp),
            sendMode,
            messages
        });
        return externalMessage(contract, seqno, transfer);
    }

    private async toWalletV5External({ messages, sendMode }: WalletOutgoingMessage) {
        const timestamp = await getServerTime(this.api.tonApi);
        const seqno = await getWalletSeqNo(this.api.tonApi, this.wallet.rawAddress);

        if (
            this.wallet.version !== WalletVersion.V5R1 &&
            this.wallet.version !== WalletVersion.V5_BETA
        ) {
            throw new Error(`Unsupported wallet version: ${this.wallet.version}`);
        }

        const contract = walletContractFromState(this.wallet) as WalletContractV5R1;
        const transfer = await contract.createTransfer({
            authType: 'internal',
            seqno,
            signer: this.signer,
            timeout: this.getTTL(timestamp),
            sendMode,
            messages
        });
        return externalMessage(contract, seqno, transfer);
    }

    private async toExternal({ messages, sendMode }: WalletOutgoingMessage) {
        if (
            this.wallet.version === WalletVersion.V5R1 ||
            this.wallet.version === WalletVersion.V5_BETA
        ) {
            return this.toWalletV5External({ messages, sendMode });
        }

        return this.toWalletV4External({ messages, sendMode });
    }

    private getTTL(unixTimestamp: number) {
        return unixTimestamp + this.batteryConfig.messageTtl;
    }
}
