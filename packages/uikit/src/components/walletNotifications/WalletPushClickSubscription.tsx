import { WalletPushClick } from '@tonkeeper/core/dist/AppSdk';
import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import {
    parseBackupDeeplink,
    parseBatteryDeeplink,
    parseHistoryDeeplink,
    parseMainDeeplink,
    parsePerpsDeeplink,
    parseReceiveDeeplink,
    parseStakingDeeplink,
    parseTradeAssetDeeplink,
    parseTradingDeeplink
} from '@tonkeeper/core/dist/service/deeplinkingService';
import { FC, useEffect, useState } from 'react';

import { useAnalyticsTrack } from '../../hooks/analytics';
import { useAppSdk } from '../../hooks/appSdk';
import {
    useOpenBackupDeeplink,
    useOpenBatteryDeeplink,
    useOpenHistoryDeeplink,
    useOpenMainDeeplink,
    useOpenPerpsDeeplink,
    useOpenReceiveDeeplink,
    useOpenStakingDeeplink,
    useOpenTradeAssetDeeplink,
    useOpenTradingDeeplink
} from '../../hooks/deeplinks/useNavigationDeeplinks';
import { useAccountsState } from '../../state/accounts';
import { useActiveAccount, useMutateActiveAccount } from '../../state/wallet';

/**
 * A push leads only to a screen. Links that would start a transfer, a dApp connection or open a
 * site are dropped: a notification from the wallet itself must not bring a request the user did
 * not start.
 */
const usePushLinkOpener = () => {
    const openPerps = useOpenPerpsDeeplink();
    const openTrading = useOpenTradingDeeplink();
    const openTradeAsset = useOpenTradeAssetDeeplink();
    const openStaking = useOpenStakingDeeplink();
    const openBattery = useOpenBatteryDeeplink();
    const openReceive = useOpenReceiveDeeplink();
    const openBackup = useOpenBackupDeeplink();
    const openHistory = useOpenHistoryDeeplink();
    const openMain = useOpenMainDeeplink();

    return (link: string) => {
        const perps = parsePerpsDeeplink(link);
        if (perps) return openPerps(perps);
        const trading = parseTradingDeeplink(link);
        if (trading) return openTrading(trading);
        const asset = parseTradeAssetDeeplink(link);
        if (asset) return openTradeAsset(asset);
        if (parseStakingDeeplink(link)) return openStaking();
        if (parseBatteryDeeplink(link)) return openBattery();
        if (parseReceiveDeeplink(link)) return openReceive();
        if (parseBackupDeeplink(link)) return openBackup();
        if (parseHistoryDeeplink(link)) return openHistory();
        if (parseMainDeeplink(link)) return openMain();
        console.warn('wallet push: link does not lead to a screen', link);
    };
};

/**
 * A click survives the shell swap that switching to its wallet causes: the next mount of this
 * component picks it up and opens the link.
 */
let waitingClick: WalletPushClick | null = null;
let switchingTo: string | null = null;

/** Opens what a clicked notification points to, in the wallet the notification is about. */
export const WalletPushClickSubscription: FC = () => {
    const sdk = useAppSdk();
    const [click, setClick] = useState(() => waitingClick);
    const accounts = useAccountsState();
    const activeAccount = useActiveAccount();
    const { mutateAsync: setActiveAccount } = useMutateActiveAccount();
    const openLink = usePushLinkOpener();
    const track = useAnalyticsTrack();

    const remember = (next: WalletPushClick | null) => {
        waitingClick = next;
        setClick(next);
    };

    useEffect(
        () =>
            sdk.walletNotifications?.onClick(next => {
                void track({
                    eventName: 'push_click',
                    push_id: next.pushId,
                    deep_link: next.deeplink
                });
                switchingTo = null;
                remember(next);
            }),
        [sdk, track]
    );

    useEffect(() => {
        if (!click) return;
        const target = click.walletId
            ? accounts.find(
                  account => multichainApiWalletCredentials(account)?.walletId === click.walletId
              )
            : undefined;

        if (click.walletId && !target) {
            remember(null);
            return;
        }
        if (target && target.id !== activeAccount.id) {
            if (switchingTo === target.id) return;
            switchingTo = target.id;
            setActiveAccount(target.id).catch(e => {
                console.warn('wallet push: wallet not opened', e);
                switchingTo = null;
                remember(null);
            });
            return;
        }

        switchingTo = null;
        remember(null);
        if (click.deeplink) {
            try {
                openLink(click.deeplink);
            } catch (e) {
                console.warn('wallet push: link not opened', e);
            }
        }
        // `openLink` and `setActiveAccount` change identity on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [click, accounts, activeAccount.id]);

    return null;
};
