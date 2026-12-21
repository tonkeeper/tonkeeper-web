import { AssetAmount } from './asset/asset-amount';
import { TonAsset } from './asset/ton-asset';
import { TronAsset } from './asset/tron-asset';

export type TransactionFee = TonTransactionFee | TronTransactionFee;

export type TonTransactionFee = TransactionFeeTonAsset | TransactionFeeBattery;
export type TronTransactionFee =
    | TransactionFeeTronAsset
    | TransactionFeeBattery
    | TransactionFeeTonAssetRelayed
    | TransactionFeeFreeTransfer;

export type TransactionFeeTonAsset = {
    type: 'ton-asset';
    extra: AssetAmount<TonAsset>;
};

export type TransactionFeeBattery = {
    type: 'battery';
    charges: number;
    /** Charges the battery gets back from the transaction's excess. */
    excessCharges?: number;
};

export type TransactionFeeFreeTransfer = {
    type: 'free-transfer';
};

export type TransactionFeeTronAsset = {
    type: 'tron-asset';
    extra: AssetAmount<TronAsset>;
};

export type TransactionFeeTonAssetRelayed = {
    type: 'ton-asset-relayed';
    extra: AssetAmount<TonAsset>;
    sendToAddress: string;
};

export function isTransactionFeeRefund(fee?: TransactionFee): boolean {
    return fee?.type === 'ton-asset' && fee.extra.weiAmount.lt(0);
}
