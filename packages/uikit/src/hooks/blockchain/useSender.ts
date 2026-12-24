import {
    BatteryMessageSender,
    GaslessMessageSender,
    LedgerMessageSender,
    MultisigCreateOrderSender,
    Sender,
    WalletMessageSender
} from '@tonkeeper/core/dist/service/ton-blockchain/sender';
import {
    useAccountsState,
    useActiveAccount,
    useActiveApi,
    useActiveConfig,
    useActiveTonWalletConfig
} from '../../state/wallet';
import { assertUnreachable } from '@tonkeeper/core/dist/utils/types';
import {
    useBatteryApi,
    useBatteryAuthToken,
    useBatteryBalance,
    requireBatteryServiceConfig,
    useBatteryServiceConfig,
    useBatteryUnitTonRate,
    useRequestBatteryAuthToken,
    useCanSeeBattery,
    useBatteryOnChainRechargeMethods
} from '../../state/battery';
import { useGetAccountSigner } from '../../state/mnemonic';
import { useCallback, useMemo } from 'react';
import { jettonToTonAsset, TonAsset } from '@tonkeeper/core/dist/entries/crypto/asset/ton-asset';
import { Account, AccountTonMultisig } from '@tonkeeper/core/dist/entries/account';
import { TON_ASSET } from '@tonkeeper/core/dist/entries/crypto/asset/constants';
import { getMultisigSignerInfo } from '../../state/multisig';
import { Multisig } from '@tonkeeper/core/dist/tonApiV2';
import type { CellSigner } from '@tonkeeper/core/dist/entries/signer';
import { estimationSigner } from '@tonkeeper/core/dist/service/ton-blockchain/utils';
import {
    isStandardTonWallet,
    TonWalletStandard,
    WalletVersion
} from '@tonkeeper/core/dist/entries/wallet';
import { TonConnectTransactionPayload } from '@tonkeeper/core/dist/entries/tonConnect';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { TonConnectTransactionService } from '@tonkeeper/core/dist/service/ton-blockchain/ton-connect-transaction.service';
import { useAssets } from '../../state/home';
import { JettonEncoder } from '@tonkeeper/core/dist/service/ton-blockchain/encoder/jetton-encoder';
import { Address, toNano } from '@ton/core';
import {
    useTwoFAWalletConfigMayBeOfMultisigHost,
    useTwoFAApi,
    useTwoFAServiceConfig,
    useTwoFAWalletConfig
} from '../../state/two-fa';
import { TwoFAMessageSender } from '@tonkeeper/core/dist/service/ton-blockchain/sender/two-fa-message-sender';
import { useConfirmTwoFANotification } from '../../components/modals/ConfirmTwoFANotificationControlled';
import { BLOCKCHAIN_NAME } from '@tonkeeper/core/dist/entries/crypto';
import { TronAsset } from '@tonkeeper/core/dist/entries/crypto/asset/tron-asset';
import { QueryKey } from '../../libs/queryKey';
import { useJettonList } from '../../state/jetton';
import { seeIfValidTonAddress } from '@tonkeeper/core/dist/utils/common';
import { FLAGGED_FEATURE, useIsFeatureEnabled } from '../../state/tonendpoint';

export type SenderChoice =
    | { type: 'multisig'; ttlSeconds: number }
    | { type: 'external' }
    | { type: 'battery' }
    | { type: 'gasless'; asset: TonAsset };

export type TonSenderChoiceUserAvailable = Exclude<
    SenderChoice,
    { type: 'multisig'; ttlSeconds: number }
>;

export type TonSenderTypeUserAvailable = TonSenderChoiceUserAvailable['type'];

export const useAvailableTonSendersChoices = (
    operation:
        | { type: 'transfer'; asset: TonAsset | TronAsset }
        | { type: 'multisend-transfer'; asset: TonAsset }
        | { type: 'nfr_transfer' }
) => {
    const { data: config } = useActiveTonWalletConfig();
    const { data: batteryBalance } = useBatteryBalance();
    const account = useActiveAccount();
    const { batteryReservedAmount } = useActiveConfig();
    const gaslessJettons = useGaslessJettonMasters();
    const canUseBattery = useCanSeeBattery();
    const isGaslessEnabled = useIsFeatureEnabled(FLAGGED_FEATURE.GASLESS);
    const [walletInfo] = useAssets();
    const { data: twoFaConfig, isEnabled: isTwoFAEnabled } = useTwoFAWalletConfig();

    const asset = 'asset' in operation ? operation.asset : undefined;

    return useQuery<TonSenderChoiceUserAvailable[]>(
        [
            'available-sender-choices',
            operation.type,
            asset,
            config,
            batteryBalance,
            account.type,
            batteryReservedAmount,
            gaslessJettons,
            canUseBattery,
            walletInfo,
            twoFaConfig,
            isGaslessEnabled
        ],
        () => {
            if (asset?.blockchain === BLOCKCHAIN_NAME.TRON) {
                return [EXTERNAL_SENDER_CHOICE];
            }
            if (
                account.type !== 'mnemonic' &&
                account.type !== 'mam' &&
                account.type !== 'multichain'
            ) {
                return [EXTERNAL_SENDER_CHOICE];
            }
            if (operation.type === 'multisend-transfer') {
                return [EXTERNAL_SENDER_CHOICE];
            }

            if (twoFaConfig?.status === 'active') {
                return [EXTERNAL_SENDER_CHOICE];
            }

            let batteryAvailable = false;
            if (operation.type === 'transfer') {
                batteryAvailable =
                    !!config?.batterySettings.enabledForTokens && asset?.id !== TON_ASSET.id;
            } else if (operation.type === 'nfr_transfer') {
                batteryAvailable = !!config?.batterySettings.enabledForNfts;
            }

            if (!canUseBattery) {
                batteryAvailable = false;
            }

            const potentialSenders: {
                choice: TonSenderChoiceUserAvailable;
                priority: number;
            }[] = [{ choice: EXTERNAL_SENDER_CHOICE, priority: 2 }];

            if (batteryAvailable && batteryBalance && batteryBalance.batteryUnitsBalance.gt(0)) {
                if (!batteryReservedAmount) {
                    potentialSenders.push({
                        choice: BATTERY_SENDER_CHOICE,
                        priority: 0
                    });
                } else if (
                    batteryBalance.tonUnitsReserved.relativeAmount.gte(batteryReservedAmount)
                ) {
                    potentialSenders.push({
                        choice: BATTERY_SENDER_CHOICE,
                        priority: 4
                    });
                }
            }

            if (isGaslessEnabled && isGaslessAvailable({ asset, account, gaslessJettons })) {
                if (
                    walletInfo!.ton.info.balance <
                    JettonEncoder.jettonTransferAmount + toNano(0.005)
                ) {
                    potentialSenders.push({
                        choice: { type: 'gasless', asset: asset! },
                        priority: 3
                    });
                } else {
                    potentialSenders.push({
                        choice: { type: 'gasless', asset: asset! },
                        priority: 1
                    });
                }
            }
            potentialSenders.sort((s1, s2) => s2.priority - s1.priority);

            return potentialSenders.map(s => s.choice);
        },
        {
            enabled:
                batteryBalance !== undefined &&
                walletInfo !== undefined &&
                config !== undefined &&
                (!isTwoFAEnabled || twoFaConfig !== undefined)
        }
    );
};

export const useTonConnectAvailableSendersChoices = (payload: TonConnectTransactionPayload) => {
    const api = useActiveApi();
    const batteryApi = useBatteryApi();
    const { data: batteryAuthToken } = useBatteryAuthToken();
    const { data: batteryBalance } = useBatteryBalance();
    const account = useActiveAccount();
    const batteryConfig = useBatteryServiceConfig();
    const canUseBattery = useCanSeeBattery();
    const isGaslessEnabled = useIsFeatureEnabled(FLAGGED_FEATURE.GASLESS);
    const { data: twoFaConfig } = useTwoFAWalletConfig();
    const batteryUnitTonRate = useBatteryUnitTonRate();
    const gaslessJettons = useGaslessJettonMasters();
    const { data: jettons } = useJettonList();
    const batteryAuthTokenWithBalance =
        canUseBattery && batteryAuthToken && batteryBalance?.batteryUnitsBalance.gt(0)
            ? batteryAuthToken
            : undefined;

    return useQuery<TonSenderChoiceUserAvailable[]>(
        [
            'ton-connect-sender-choices',
            payload,
            account,
            batteryAuthToken,
            batteryBalance?.batteryUnitsBalance.toFixed(0),
            canUseBattery,
            batteryConfig,
            twoFaConfig?.status,
            batteryUnitTonRate,
            gaslessJettons,
            jettons,
            isGaslessEnabled
        ],
        async () => {
            if (account.type === 'ledger' || twoFaConfig?.status === 'active') {
                return [EXTERNAL_SENDER_CHOICE];
            }
            const choices: TonSenderChoiceUserAvailable[] = [EXTERNAL_SENDER_CHOICE];

            const tonConnectService = new TonConnectTransactionService(
                api,
                account.activeTonWallet
            );

            let externalSenderEstimationError = false;
            try {
                const externalSender = new WalletMessageSender(
                    api,
                    account.activeTonWallet as TonWalletStandard,
                    estimationSigner
                );

                await tonConnectService.estimate(externalSender, payload);
            } catch (e) {
                externalSenderEstimationError = true;
            }

            if (
                batteryAuthTokenWithBalance &&
                batteryConfig &&
                isStandardTonWallet(account.activeTonWallet) &&
                payload.messagesVariants?.battery
            ) {
                const batterySender = new BatteryMessageSender(
                    {
                        messageTtl: batteryConfig.messageTtl,
                        excessAddress: batteryConfig.excessAccount,
                        authToken: batteryAuthTokenWithBalance,
                        batteryUnitTonRate
                    },
                    { batteryApi, tonApi: api },
                    account.activeTonWallet,
                    estimationSigner
                );

                try {
                    await tonConnectService.estimate(batterySender, payload);

                    choices.unshift(BATTERY_SENDER_CHOICE);
                } catch (e) {
                    console.error(e);
                }
            }

            if (
                batteryAuthToken &&
                batteryConfig &&
                isGaslessEnabled &&
                payload.messagesVariants?.gasless &&
                isStandardTonWallet(account.activeTonWallet) &&
                payload.messagesVariants.gasless.options?.asset &&
                seeIfValidTonAddress(payload.messagesVariants.gasless.options?.asset)
            ) {
                const assetAddress = Address.parse(
                    payload.messagesVariants.gasless.options?.asset
                ).toRawString();
                if (
                    assetAddress &&
                    gaslessJettons?.includes(assetAddress) &&
                    jettons?.balances.some(j => j.jetton.address === assetAddress)
                ) {
                    const asset = jettonToTonAsset(assetAddress, jettons);
                    const gaslessSender = new GaslessMessageSender(
                        {
                            payWithAsset: asset,
                            excessAddress: batteryConfig.excessAccount,
                            messageTtl: batteryConfig.messageTtl,
                            authToken: batteryAuthToken
                        },
                        { tonApi: api, batteryApi },
                        account.activeTonWallet,
                        estimationSigner
                    );

                    try {
                        await tonConnectService.estimate(gaslessSender, payload);

                        if (externalSenderEstimationError) {
                            choices.unshift({ type: 'gasless', asset });
                        } else {
                            choices.push({ type: 'gasless', asset });
                        }
                    } catch (e) {
                        console.error(e);
                    }
                }
            }

            return choices;
        },
        {
            enabled:
                batteryAuthToken !== undefined &&
                batteryBalance !== undefined &&
                jettons !== undefined,
            keepPreviousData: true
        }
    );
};

export const EXTERNAL_SENDER_CHOICE = { type: 'external' } as const satisfies SenderChoice;
export const BATTERY_SENDER_CHOICE = { type: 'battery' } as const satisfies SenderChoice;

export const useGetEstimationSender = (senderChoice: SenderChoice = EXTERNAL_SENDER_CHOICE) => {
    const api = useActiveApi();
    const batteryApi = useBatteryApi();
    const batteryConfig = useBatteryServiceConfig();
    const { data: authToken } = useBatteryAuthToken();
    const activeAccount = useActiveAccount();
    const { mutateAsync } = useRequestBatteryAuthToken();
    const accounts = useAccountsState();
    const gaslessJettons = useGaslessJettonMasters();
    const twoFaApi = useTwoFAApi();
    const { data: twoFAConfig } = useTwoFAWalletConfigMayBeOfMultisigHost();
    const batteryUnitTonRate = useBatteryUnitTonRate();
    const client = useQueryClient();
    const isGaslessEnabled = useIsFeatureEnabled(FLAGGED_FEATURE.GASLESS);

    const wallet = activeAccount.activeTonWallet;

    const multisigChoiceCallback = useCallback(async () => {
        if (senderChoice.type !== 'multisig' || activeAccount.type !== 'ton-multisig') {
            throw new Error('Multisig sender available only for multisig accounts');
        }

        const { signerWallet } = getMultisigSignerInfo(
            accounts,
            activeAccount as AccountTonMultisig
        );

        const multisig = await client.fetchQuery<Multisig>([
            QueryKey.multisigWallet,
            activeAccount.activeTonWallet.rawAddress
        ]);
        if (!multisig) {
            throw new Error('Multisig not found');
        }

        let hostWalletSender;
        if (twoFAConfig?.status === 'active') {
            hostWalletSender = new TwoFAMessageSender(
                { tonApi: api, twoFaApi },
                signerWallet,
                estimationSigner,
                twoFAConfig.pluginAddress
            );
        } else {
            hostWalletSender = new WalletMessageSender(api, signerWallet, estimationSigner);
        }

        return new MultisigCreateOrderSender(
            api,
            multisig,
            senderChoice.ttlSeconds,
            signerWallet,
            hostWalletSender
        );
    }, [senderChoice, accounts, activeAccount, client, twoFAConfig, api, twoFaApi]);

    const otherChoicesCallback = useMemo(() => {
        if (!senderChoice) {
            return undefined;
        }
        if (
            (senderChoice.type === 'battery' || senderChoice.type === 'gasless') &&
            authToken === undefined
        ) {
            return undefined;
        }

        return async () => {
            if (activeAccount.type === 'watch-only') {
                throw new Error("Can't send a transfer using this account");
            }

            if (senderChoice.type === 'multisig') {
                throw new Error('Unexpected sender choice: multisig');
            }

            if (!isStandardTonWallet(wallet)) {
                throw new Error("Can't send a transfer using this wallet type");
            }

            if (activeAccount.type === 'ledger') {
                if (senderChoice.type !== 'external') {
                    throw new Error("Can't send a transfer using this account");
                }
                return new WalletMessageSender(api, wallet, estimationSigner);
            }

            if (twoFAConfig?.status === 'active' || twoFAConfig?.status === 'disabling') {
                return new TwoFAMessageSender(
                    { tonApi: api, twoFaApi },
                    wallet,
                    estimationSigner,
                    twoFAConfig.pluginAddress
                );
            }

            if (senderChoice.type === 'external') {
                return new WalletMessageSender(api, wallet, estimationSigner);
            }

            if (senderChoice.type === 'gasless') {
                if (
                    !isGaslessEnabled ||
                    !isGaslessAvailable({
                        asset: senderChoice.asset,
                        account: activeAccount,
                        gaslessJettons
                    })
                ) {
                    throw new Error(
                        `Jetton ${senderChoice.asset.symbol} not configured for gasless`
                    );
                }
                const token = authToken ?? (await mutateAsync());
                if (!token) {
                    throw new Error('Auth token not found');
                }
                const { excessAccount, messageTtl } = requireBatteryServiceConfig(batteryConfig);
                return new GaslessMessageSender(
                    {
                        payWithAsset: senderChoice.asset,
                        excessAddress: excessAccount,
                        messageTtl,
                        authToken: token
                    },
                    { tonApi: api, batteryApi },
                    wallet,
                    estimationSigner
                );
            }

            if (senderChoice.type === 'battery') {
                let _authToken = authToken;
                if (_authToken === null) {
                    _authToken = await mutateAsync();
                }

                const { excessAccount, messageTtl } = requireBatteryServiceConfig(batteryConfig);
                return new BatteryMessageSender(
                    {
                        excessAddress: excessAccount,
                        messageTtl,
                        authToken: _authToken!,
                        batteryUnitTonRate
                    },
                    {
                        tonApi: api,
                        batteryApi
                    },
                    wallet,
                    estimationSigner
                );
            }

            assertUnreachable(senderChoice);
        };
    }, [
        senderChoice,
        authToken,
        activeAccount,
        wallet,
        batteryApi,
        batteryConfig,
        mutateAsync,
        gaslessJettons,
        twoFaApi,
        twoFAConfig,
        batteryUnitTonRate,
        isGaslessEnabled,
        api
    ]);

    return senderChoice.type === 'multisig' ? multisigChoiceCallback : otherChoicesCallback;
};

export const useGetSender = () => {
    const api = useActiveApi();
    const batteryApi = useBatteryApi();
    const batteryConfig = useBatteryServiceConfig();
    const { data: authToken } = useBatteryAuthToken();
    const getSigner = useGetAccountSigner();
    const activeAccount = useActiveAccount();
    const { mutateAsync } = useRequestBatteryAuthToken();
    const accounts = useAccountsState();
    const gaslessJettons = useGaslessJettonMasters();
    const isGaslessEnabled = useIsFeatureEnabled(FLAGGED_FEATURE.GASLESS);
    const twoFaApi = useTwoFAApi();

    const { data: twoFAConfig } = useTwoFAWalletConfigMayBeOfMultisigHost();
    const {
        controller: controllerTwoFa,
        onOpen: openTwoFaConfirmTelegram,
        onClose: closeTwoFaConfirmTelegram
    } = useConfirmTwoFANotification();
    const twoFAServiceConfig = useTwoFAServiceConfig();
    const batteryUnitTonRate = useBatteryUnitTonRate();

    const wallet = activeAccount.activeTonWallet;

    const client = useQueryClient();

    return useCallback(
        /** `unlockedSigner` signs for the active wallet instead of one that asks for the password. */
        // eslint-disable-next-line complexity
        async (
            senderChoice: SenderChoice = EXTERNAL_SENDER_CHOICE,
            unlockedSigner?: CellSigner
        ): Promise<Sender> => {
            if (activeAccount.type === 'watch-only') {
                throw new Error("Can't send a transfer using this account");
            }

            /**
             * create multisig order
             */
            if (senderChoice.type === 'multisig') {
                if (activeAccount.type !== 'ton-multisig') {
                    throw new Error('Multisig sender available only for multisig accounts');
                }

                const { signerAccount, signerWallet } = getMultisigSignerInfo(
                    accounts,
                    activeAccount as AccountTonMultisig
                );
                const signer = await getSigner(signerAccount.id, signerWallet.id);

                const multisig = await client.fetchQuery<Multisig>([
                    QueryKey.multisigWallet,
                    activeAccount.activeTonWallet.rawAddress
                ]);
                if (!multisig) {
                    throw new Error('Multisig not found');
                }

                let hostWalletSender;

                if (signer.type === 'ledger') {
                    hostWalletSender = new LedgerMessageSender(api, signerWallet, signer);
                } else if (twoFAConfig?.status === 'active') {
                    hostWalletSender = new TwoFAMessageSender(
                        { tonApi: api, twoFaApi },
                        signerWallet,
                        signer,
                        twoFAConfig.pluginAddress,
                        {
                            controllerTwoFa,
                            openConfirmModal: () => {
                                openTwoFaConfirmTelegram();
                                return closeTwoFaConfirmTelegram;
                            },
                            confirmMessageTGTtlSeconds:
                                twoFAServiceConfig.confirmMessageTGTtlSeconds
                        }
                    );
                } else {
                    hostWalletSender = new WalletMessageSender(api, signerWallet, signer);
                }

                return new MultisigCreateOrderSender(
                    api,
                    multisig,
                    senderChoice.ttlSeconds,
                    signerWallet,
                    hostWalletSender
                );
            }

            /**
             * sign existing multisig order
             */
            if (activeAccount.type === 'ton-multisig') {
                if (senderChoice.type !== 'external') {
                    throw new Error('Multisig signes existing orders only via external sender');
                }

                const { signerAccount, signerWallet } = getMultisigSignerInfo(
                    accounts,
                    activeAccount as AccountTonMultisig
                );
                const signer = await getSigner(signerAccount.id, signerWallet.id);

                if (signer.type === 'ledger') {
                    return new LedgerMessageSender(api, signerWallet, signer);
                } else if (twoFAConfig?.status === 'active') {
                    return new TwoFAMessageSender(
                        { tonApi: api, twoFaApi },
                        signerWallet,
                        signer,
                        twoFAConfig.pluginAddress,
                        {
                            controllerTwoFa,
                            openConfirmModal: () => {
                                openTwoFaConfirmTelegram();
                                return closeTwoFaConfirmTelegram;
                            },
                            confirmMessageTGTtlSeconds:
                                twoFAServiceConfig.confirmMessageTGTtlSeconds
                        }
                    );
                } else {
                    return new WalletMessageSender(api, signerWallet, signer);
                }
            }

            if (!isStandardTonWallet(wallet)) {
                throw new Error("Can't send a transfer using this wallet type");
            }

            const signer = unlockedSigner ?? (await getSigner(activeAccount.id));

            if (!signer) {
                throw new Error("Can't send a transfer using this account");
            }

            if (signer.type === 'ledger') {
                if (senderChoice.type !== 'external') {
                    throw new Error("Can't send a transfer using this account");
                }
                return new LedgerMessageSender(api, wallet, signer);
            }

            if (twoFAConfig?.status === 'active' || twoFAConfig?.status === 'disabling') {
                return new TwoFAMessageSender(
                    { tonApi: api, twoFaApi },
                    wallet,
                    signer,
                    twoFAConfig.pluginAddress,
                    {
                        controllerTwoFa,
                        openConfirmModal: () => {
                            openTwoFaConfirmTelegram();
                            return closeTwoFaConfirmTelegram;
                        },
                        confirmMessageTGTtlSeconds: twoFAServiceConfig.confirmMessageTGTtlSeconds
                    }
                );
            }

            if (senderChoice.type === 'external') {
                return new WalletMessageSender(api, wallet, signer);
            }

            if (senderChoice.type === 'gasless') {
                if (
                    !isGaslessEnabled ||
                    !isGaslessAvailable({
                        asset: senderChoice.asset,
                        account: activeAccount,
                        gaslessJettons
                    })
                ) {
                    throw new Error(
                        `Jetton ${senderChoice.asset.symbol} not configured for gasless`
                    );
                }
                const token = authToken ?? (await mutateAsync());
                if (!token) {
                    throw new Error('Auth token not found');
                }
                const { excessAccount, messageTtl } = requireBatteryServiceConfig(batteryConfig);
                return new GaslessMessageSender(
                    {
                        payWithAsset: senderChoice.asset,
                        excessAddress: excessAccount,
                        messageTtl,
                        authToken: token
                    },
                    { tonApi: api, batteryApi },
                    wallet,
                    signer
                );
            }

            if (senderChoice.type === 'battery') {
                let batteryToken = authToken;
                if (authToken === null) {
                    batteryToken = await mutateAsync();
                }
                if (!batteryToken) {
                    throw new Error('Auth token not found');
                }
                const { excessAccount, messageTtl } = requireBatteryServiceConfig(batteryConfig);
                return new BatteryMessageSender(
                    {
                        excessAddress: excessAccount,
                        messageTtl,
                        authToken: batteryToken,
                        batteryUnitTonRate
                    },
                    {
                        tonApi: api,
                        batteryApi
                    },
                    wallet,
                    signer
                );
            }

            assertUnreachable(senderChoice);
        },
        [
            accounts,
            batteryApi,
            batteryConfig,
            wallet,
            authToken,
            getSigner,
            activeAccount,
            mutateAsync,
            gaslessJettons,
            twoFaApi,
            twoFAConfig,
            openTwoFaConfirmTelegram,
            closeTwoFaConfirmTelegram,
            twoFAServiceConfig.confirmMessageTGTtlSeconds,
            batteryUnitTonRate,
            client,
            isGaslessEnabled,
            api,
            controllerTwoFa
        ]
    );
};

/** Jettons the Battery relayer takes as the fee, from its recharge methods (as the native apps). */
const useGaslessJettonMasters = () => {
    const { data: methods } = useBatteryOnChainRechargeMethods();
    return useMemo(
        () =>
            methods
                ?.filter(m => m.supportGasless && m.jettonMaster)
                .map(m => Address.parse(m.jettonMaster!).toRawString()),
        [methods]
    );
};

const isGaslessAvailable = ({
    gaslessJettons,
    account,
    asset
}: {
    gaslessJettons: string[] | undefined;
    asset: TonAsset | undefined;
    account: Account;
}) =>
    !!asset &&
    // Only jettons carry an Address; the coin ('TON') and extra currencies have no jetton master.
    typeof asset.address !== 'string' &&
    !!gaslessJettons?.includes(asset.address.toRawString()) &&
    isStandardTonWallet(account.activeTonWallet) &&
    account.activeTonWallet.version === WalletVersion.V5R1;
