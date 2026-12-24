import { walletVersionText } from '@tonkeeper/core/dist/entries/wallet';
import { useMemo, useState } from 'react';
import { useTranslation } from '../../hooks/translation';
import { SettingsRoute, WalletSettingsRoute, relative } from '../../libs/routes';
import { useJettonList } from '../../state/jetton';
import { useWalletNftList } from '../../state/nft';
import { useAccountsState, useActiveAccount } from '../../state/wallet';
import { useRenameNotification } from '../modals/RenameNotificationControlled';
import { WalletEmoji } from '../shared/emoji/WalletEmoji';
import { DeleteAccountNotification } from './DeleteAccountNotification';
import {
    AppsIcon,
    ListOfTokensIcon,
    LogOutIcon,
    RecoveryPhraseIcon,
    SaleBadgeIcon,
    SecurityIcon,
    WalletsIcon,
    BatteryIcon,
    LockIcon,
    BlockchainsIcon
} from './SettingsIcons';
import { SettingsItem, SettingsList } from './SettingsList';
import {
    isAccountTonWalletStandard,
    isAccountVersionEditable,
    isMnemonicAndPassword
} from '@tonkeeper/core/dist/entries/account';
import { useCanSeeBattery } from '../../state/battery';
import { useCanViewTwoFA } from '../../state/two-fa';
import { useCanUseTronForActiveWallet } from '../../state/tron/tron';
import { useNavigate } from '../../hooks/router/useNavigate';
import { FLAGGED_FEATURE, useIsFeatureEnabled } from '../../state/tonendpoint';
import { useTheme } from 'styled-components';
import { useQuantumReadinessStatus } from '../../state/quantumReadiness';
import { QuantumReadinessSheet } from '../../pages/home/multichain/quantum/QuantumReadinessSheet';
import { QUANTUM_READINESS_STATUS_KEY } from '../../pages/home/multichain/quantum/QuantumReadinessStatusText';

const SingleAccountSettings = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const account = useActiveAccount();
    const { data: jettons } = useJettonList();
    const { data: nft } = useWalletNftList();
    const { onOpen: rename } = useRenameNotification();
    const canUseBattery = useCanSeeBattery();
    const twoFAEnabled = useCanViewTwoFA();
    const canUseTron = useCanUseTronForActiveWallet();

    const isNftEnabled = useIsFeatureEnabled(FLAGGED_FEATURE.NFT);
    const theme = useTheme();
    const quantumStatus = useQuantumReadinessStatus();
    const [quantumOpen, setQuantumOpen] = useState(false);

    const accountItems = useMemo(() => {
        const items: SettingsItem[] = [
            {
                name: t('Manage_wallets'),
                icon: <WalletsIcon />,
                action: () => navigate(relative(SettingsRoute.account))
            }
        ];

        return items;
    }, [t, navigate]);

    const mainItems = useMemo<SettingsItem[]>(() => {
        const items: SettingsItem[] = [];

        if (account.type === 'mnemonic' || account.type === 'mam') {
            items.push({
                name: t('settings_recovery_phrase'),
                icon: <RecoveryPhraseIcon />,
                action: () => navigate(relative(SettingsRoute.recovery))
            });
        }
        if (account.type === 'mam') {
            items.push({
                name: t('settings_backup_wallet'),
                icon: <RecoveryPhraseIcon />,
                action: () =>
                    navigate(
                        relative(
                            SettingsRoute.recovery +
                                '/' +
                                account.id +
                                '?wallet=' +
                                account.activeTonWallet.id
                        )
                    )
            });

            items.push({
                name: t('customize'),
                icon: <WalletEmoji containerSize="28px" emojiSize="28px" emoji={account.emoji} />,
                action: () =>
                    rename({
                        accountId: account.id,
                        derivationIndex: account.activeDerivation.index
                    })
            });

            items.push({
                name: t('settings_mam_indexes'),
                icon: `#${account.derivations.length.toString()}`,
                action: () => navigate(relative(WalletSettingsRoute.derivations))
            });
        }

        if (twoFAEnabled && (account.type === 'mnemonic' || account.type === 'mam')) {
            items.push({
                name: t('two_fa_long'),
                icon: <LockIcon />,
                action: () => navigate(relative(SettingsRoute.twoFa))
            });
        }

        if (
            account.type === 'mnemonic' ||
            account.type === 'testnet' ||
            account.type === 'ton-only'
        ) {
            items.push({
                name: t('settings_wallet_version'),
                icon: walletVersionText(account.activeTonWallet.version),
                action: () => navigate(relative(SettingsRoute.version))
            });
        }

        // check available derivations length to filter and keep only non-legacy added ledger accounts
        if (account.type === 'ledger' && account.allAvailableDerivations.length > 1) {
            items.push({
                name: t('settings_ledger_indexes'),
                icon: `# ${account.activeDerivationIndex + 1}`,
                action: () => navigate(relative(SettingsRoute.ledgerIndexes))
            });
        }

        if (jettons?.balances.length) {
            items.push({
                name: t('settings_jettons_list'),
                icon: <ListOfTokensIcon />,
                action: () => navigate(relative(SettingsRoute.jettons))
            });
        }

        if (nft?.length && isNftEnabled) {
            items.push({
                name: t('settings_collectibles_list'),
                icon: <SaleBadgeIcon />,
                action: () => navigate(relative(SettingsRoute.nft))
            });
        }

        items.push({
            name: t('settings_security'),
            icon: <SecurityIcon />,
            action: () => navigate(relative(SettingsRoute.security))
        });
        if (quantumStatus) {
            items.push({
                name: t('quantum_readiness_settings_title'),
                icon: t(QUANTUM_READINESS_STATUS_KEY[quantumStatus]),
                iconColor: quantumStatus === 'not-ready' ? undefined : theme.textSecondary,
                action: () => quantumStatus !== 'ready' && setQuantumOpen(true)
            });
        }
        if (isAccountTonWalletStandard(account)) {
            items.push({
                name: t('settings_connected_apps'),
                icon: <AppsIcon />,
                action: () => navigate(relative(WalletSettingsRoute.connectedApps))
            });
        }

        if (canUseBattery) {
            items.push({
                name: t('battery_title'),
                icon: <BatteryIcon />,
                action: () => navigate(relative(WalletSettingsRoute.battery))
            });
        }

        if (canUseTron) {
            items.push({
                name: t('chains_title'),
                icon: <BlockchainsIcon />,
                action: () => navigate(relative(WalletSettingsRoute.chains))
            });
        }

        return items;
    }, [
        t,
        navigate,
        account,
        jettons,
        nft,
        twoFAEnabled,
        canUseBattery,
        canUseTron,
        isNftEnabled,
        rename,
        quantumStatus,
        theme
    ]);

    return (
        <>
            <SettingsList items={accountItems} />
            <SettingsList items={mainItems} />
            <QuantumReadinessSheet isOpen={quantumOpen} onClose={() => setQuantumOpen(false)} />
        </>
    );
};

const MultipleAccountSettings = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();

    const { data: jettons } = useJettonList();
    const { data: nft } = useWalletNftList();
    const account = useActiveAccount();
    const { onOpen: rename } = useRenameNotification();
    const canUseBattery = useCanSeeBattery();
    const twoFAEnabled = useCanViewTwoFA();

    const [deleteAccount, setDeleteAccount] = useState(false);

    const canUseTron = useCanUseTronForActiveWallet();

    const isNftEnabled = useIsFeatureEnabled(FLAGGED_FEATURE.NFT);
    const theme = useTheme();
    const quantumStatus = useQuantumReadinessStatus();
    const [quantumOpen, setQuantumOpen] = useState(false);

    const accountItems = useMemo(() => {
        const items: SettingsItem[] = [
            {
                name: t('Manage_wallets'),
                icon: <WalletsIcon />,
                action: () => navigate(relative(SettingsRoute.account))
            }
        ];

        return items;
    }, [t, navigate]);

    const mainItems = useMemo<SettingsItem[]>(() => {
        const items: SettingsItem[] = [];

        if (isMnemonicAndPassword(account)) {
            items.push({
                name: t('settings_recovery_phrase'),
                icon: <RecoveryPhraseIcon />,
                action: () => navigate(relative(SettingsRoute.recovery))
            });
        }
        if (account.type === 'mam') {
            items.push({
                name: t('settings_backup_wallet'),
                icon: <RecoveryPhraseIcon />,
                action: () =>
                    navigate(
                        relative(
                            SettingsRoute.recovery +
                                '/' +
                                account.id +
                                '?wallet=' +
                                account.activeTonWallet.id
                        )
                    )
            });

            items.push({
                name: t('customize'),
                icon: (
                    <WalletEmoji
                        containerSize="28px"
                        emojiSize="28px"
                        emoji={account.activeDerivation.emoji}
                    />
                ),
                action: () =>
                    rename({
                        accountId: account.id,
                        derivationIndex: account.activeDerivation.index
                    })
            });

            items.push({
                name: t('settings_mam_indexes'),
                icon: `#${account.derivations.length.toString()}`,
                action: () => navigate(relative(WalletSettingsRoute.derivations))
            });
        }

        if (twoFAEnabled && (account.type === 'mnemonic' || account.type === 'mam')) {
            items.push({
                name: t('two_fa_long'),
                icon: <LockIcon />,
                action: () => navigate(relative(SettingsRoute.twoFa))
            });
        }

        if (isAccountVersionEditable(account)) {
            items.push({
                name: t('settings_wallet_version'),
                icon: walletVersionText(account.activeTonWallet.version),
                action: () => navigate(relative(SettingsRoute.version))
            });
        }

        // check available derivations length to filter and keep only non-legacy added ledger accounts
        if (account.type === 'ledger' && account.allAvailableDerivations.length > 1) {
            items.push({
                name: t('settings_ledger_indexes'),
                icon: `# ${account.activeDerivationIndex + 1}`,
                action: () => navigate(relative(SettingsRoute.ledgerIndexes))
            });
        }

        if (jettons?.balances.length) {
            items.push({
                name: t('settings_jettons_list'),
                icon: <ListOfTokensIcon />,
                action: () => navigate(relative(SettingsRoute.jettons))
            });
        }

        if (nft?.length && isNftEnabled) {
            items.push({
                name: t('settings_collectibles_list'),
                icon: <SaleBadgeIcon />,
                action: () => navigate(relative(SettingsRoute.nft))
            });
        }

        items.push({
            name: t('settings_security'),
            icon: <SecurityIcon />,
            action: () => navigate(relative(SettingsRoute.security))
        });
        if (quantumStatus) {
            items.push({
                name: t('quantum_readiness_settings_title'),
                icon: t(QUANTUM_READINESS_STATUS_KEY[quantumStatus]),
                iconColor: quantumStatus === 'not-ready' ? undefined : theme.textSecondary,
                action: () => quantumStatus !== 'ready' && setQuantumOpen(true)
            });
        }
        if (isAccountTonWalletStandard(account)) {
            items.push({
                name: t('settings_connected_apps'),
                icon: <AppsIcon />,
                action: () => navigate(relative(WalletSettingsRoute.connectedApps))
            });
        }

        if (canUseBattery) {
            items.push({
                name: t('battery_title'),
                icon: <BatteryIcon />,
                action: () => navigate(relative(WalletSettingsRoute.battery))
            });
        }

        if (canUseTron) {
            items.push({
                name: t('chains_title'),
                icon: <BlockchainsIcon />,
                action: () => navigate(relative(WalletSettingsRoute.chains))
            });
        }

        items.push({
            name: t('Delete_wallet_data'),
            icon: <LogOutIcon />,
            action: () => setDeleteAccount(true)
        });
        return items;
    }, [
        t,
        navigate,
        account,
        jettons,
        nft,
        twoFAEnabled,
        canUseBattery,
        canUseTron,
        isNftEnabled,
        rename,
        quantumStatus,
        theme
    ]);

    return (
        <>
            <SettingsList items={accountItems} />
            <SettingsList items={mainItems} />
            <QuantumReadinessSheet isOpen={quantumOpen} onClose={() => setQuantumOpen(false)} />
            <DeleteAccountNotification
                account={deleteAccount ? account : undefined}
                handleClose={() => setDeleteAccount(false)}
            />
        </>
    );
};

export const AccountSettings = () => {
    const accounts = useAccountsState();

    if (accounts.length > 1) {
        return <MultipleAccountSettings />;
    } else {
        return <SingleAccountSettings />;
    }
};
