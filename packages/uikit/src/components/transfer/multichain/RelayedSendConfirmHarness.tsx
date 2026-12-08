import BigNumber from 'bignumber.js';
import { FC, useState } from 'react';

import { MultichainWalletAsset } from '@tonkeeper/core/dist/service/multichainWalletService';

import { FeeMethodEstimate, RelayedSendConfirm } from './SendConfirmShell';
import { MultichainSendState } from './multichainSendShared';

const ETH: MultichainWalletAsset = {
    assetId: 'ethereum/mainnet/coin',
    chain: 'evm',
    name: 'Ether',
    symbol: 'ETH',
    decimals: 18,
    image: '',
    balance: '1000000000000000',
    verification: 'whitelist',
    isHidden: false,
    price: new BigNumber('3000')
};

const STATE: MultichainSendState = {
    asset: ETH,
    toAddress: '0x000000000000000000000000000000000000dEaD',
    amount: 1_000_000_000_000_000n,
    amountDisplay: '0.001',
    from: 'wallet_screen',
    isMax: false
};

type Key = 'battery' | 'eth';

const method = (key: Key, insufficient: boolean): FeeMethodEstimate<Key> => ({
    key,
    title: key === 'battery' ? 'Battery' : 'ETH',
    icon: null,
    fee: undefined,
    text: {
        amount: key === 'battery' ? '73 charges' : '0.0004 ETH',
        unit: key === 'battery' ? 'Battery' : 'ETH',
        row: {
            value: key === 'battery' ? '73 charges' : '0.0004',
            unit: key === 'battery' ? 'Battery' : 'ETH'
        }
    },
    isLoading: false,
    isError: false,
    insufficient,
    refetch: () => {}
});

const pickFirstPayable = (list: FeeMethodEstimate<Key>[]) =>
    list.find(e => !e.insufficient)?.key ?? list[0]?.key;

export const BatteryShortHarness: FC<{ ethInsufficient: boolean }> = ({ ethInsufficient }) => (
    <RelayedSendConfirm<Key>
        isOpen
        state={STATE}
        onClose={() => {}}
        estimates={[method('battery', true), method('eth', ethInsufficient)]}
        methodsLoading={false}
        pickDefault={pickFirstPayable}
        send={{
            isLoading: false,
            isSuccess: false,
            isError: false,
            error: null,
            reset: () => {}
        }}
        canSend={() => true}
        onSend={() => {}}
    />
);

export const BatteryShortEthLoadsHarness: FC = () => {
    const [ethInsufficient, setEthInsufficient] = useState(true);
    return (
        <>
            <button onClick={() => setEthInsufficient(false)}>eth-ready</button>
            <BatteryShortHarness ethInsufficient={ethInsufficient} />
        </>
    );
};

export const PickedEthTurnsShortHarness: FC = () => {
    const [ethInsufficient, setEthInsufficient] = useState(false);
    return (
        <>
            <button onClick={() => setEthInsufficient(true)}>eth-short</button>
            <RelayedSendConfirm<Key>
                isOpen
                state={STATE}
                onClose={() => {}}
                estimates={[method('battery', false), method('eth', ethInsufficient)]}
                methodsLoading={false}
                pickDefault={pickFirstPayable}
                send={{
                    isLoading: false,
                    isSuccess: false,
                    isError: false,
                    error: null,
                    reset: () => {}
                }}
                canSend={() => true}
                onSend={() => {}}
            />
        </>
    );
};
