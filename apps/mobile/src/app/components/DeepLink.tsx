import {
    CONNECT_EVENT_ERROR_CODES,
    ConnectEvent,
    ConnectRequest,
    DAppManifest,
    TonConnectEventPayload
} from '@tonkeeper/core/dist/entries/tonConnect';
import { TonConnectConnectionParams } from '@tonkeeper/core/dist/service/tonConnect/connectionService';
import { TonConnectNotification } from '@tonkeeper/uikit/dist/components/connect/TonConnectNotification';
import {
    useCompleteHttpConnection,
    useCompleteInjectedConnection
} from '@tonkeeper/uikit/dist/components/connect/connectHook';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    subscribeToSignerResponse,
    subscribeToSignerUrlOpened,
    subscribeToTonOrTonConnectUrlOpened,
    tonConnectSSE
} from '../../libs/ton-connect/capacitor-http-connector';
import { Account } from '@tonkeeper/core/dist/entries/account';
import { WalletId } from '@tonkeeper/core/dist/entries/wallet';
import { parseSignerLink } from '@tonkeeper/core/dist/service/walletService';
import { SignerLinkReview } from '@tonkeeper/uikit/dist/pages/signer/LinkPage';
import { useRenameNotification } from '@tonkeeper/uikit/dist/components/modals/RenameNotificationControlled';
import { closeModal, Modal } from '@tonkeeper/uikit/dist/primitives/Modal';
import { useAppSdk } from '@tonkeeper/uikit/dist/hooks/appSdk';
import {
    RedirectToTonkeeperMobile,
    tonkeeperMobileTonConnectDeeplinkScheme,
    tonkeeperMobileTonDeeplinkScheme
} from './RedirectToTonkeeperMobile';
import { useTonTransactionNotification } from '@tonkeeper/uikit/dist/components/modals/TonTransactionNotificationControlled';
import { errorMessage } from '@tonkeeper/core/dist/utils/types';
import { TonAddressNetworkMismatchError } from '@tonkeeper/core/dist/utils/addressNetwork';
import { useTranslation } from '@tonkeeper/uikit/dist/hooks/translation';
import { useToast } from '@tonkeeper/uikit/dist/hooks/useNotification';
import { tonConnectTonkeeperProAppName } from '@tonkeeper/core/dist/service/tonConnect/connectService';
import { capacitorTonConnectInjectedConnector } from '../../libs/ton-connect/capacitor-injected-connector';
import { CapacitorDappBrowser } from '../../libs/plugins/dapp-browser-plugin';
import { TonConnectError } from '@tonkeeper/core/dist/entries/exception';
import { useDeeplinkHandlers } from '@tonkeeper/uikit/dist/hooks/deeplinks/useDeeplinkHandlers';
import { useTrackDeeplinkOpen } from '@tonkeeper/uikit/dist/hooks/analytics/deeplink-open';

const PairSignerLinkPrompt = () => {
    const [link, setLink] = useState<{ publicKey: string | null; name: string | null }>({
        publicKey: null,
        name: null
    });
    const [isOpen, setIsOpen] = useState(false);
    const { onOpen: openRename } = useRenameNotification();

    useEffect(() => {
        return subscribeToSignerUrlOpened(url => {
            try {
                setLink(parseSignerLink(url));
            } catch {
                setLink({ publicKey: null, name: null });
            }
            setIsOpen(true);
        });
    }, []);

    const onClose = () => setIsOpen(false);

    return (
        <Modal isOpen={isOpen} onClose={onClose}>
            <SignerLinkReview
                publicKey={link.publicKey}
                name={link.name}
                onClose={onClose}
                onAdded={account => {
                    setIsOpen(false);
                    closeModal('add-wallet-signer');
                    openRename({ accountId: account.id });
                }}
            />
        </Modal>
    );
};

const useInjectedBridgeConnectionSubscription = (
    setParams: (params: TonConnectConnectionParams) => void
) => {
    const ref = useRef<{
        resolve: (value: ConnectEvent) => void;
        reject: (reason?: unknown) => void;
    } | null>(null);
    useEffect(() => {
        capacitorTonConnectInjectedConnector.setConnectHandler(
            (request: ConnectRequest, webViewOrigin: string) => {
                return new Promise<ConnectEvent>(async (resolve, reject) => {
                    try {
                        setParams({
                            type: 'injected',
                            protocolVersion: 2,
                            request,
                            appName: tonConnectTonkeeperProAppName,
                            webViewOrigin
                        });
                    } catch (e) {
                        reject(e);
                        return;
                    }
                    // Only the request on screen owns the answer: a ton_proof signed for one
                    // dApp must not go to another.
                    ref.current?.reject('Request Cancelled');
                    ref.current = { resolve, reject };
                    await CapacitorDappBrowser.setIsMainViewInFocus('tc-connect', true);
                });
            }
        );
    }, [setParams]);

    return ref;
};

export const DeepLinkSubscription = () => {
    const sdk = useAppSdk();
    const { t } = useTranslation();
    useEffect(() => {
        return subscribeToSignerResponse(val => {
            sdk.uiEvents.emit('signerTxResponse', { method: 'signerTxResponse', params: val });
        });
    }, [sdk.uiEvents]);

    const [params, setParams] = useState<TonConnectConnectionParams | null>(null);
    /** Set as soon as a request is accepted; one request is confirmed at a time. */
    const pendingParams = useRef<TonConnectConnectionParams | null>(null);

    const onNewParamsReceived = useCallback((p: TonConnectConnectionParams | null) => {
        if (p && pendingParams.current) {
            throw new TonConnectError(
                'Another request is in progress',
                CONNECT_EVENT_ERROR_CODES.BAD_REQUEST_ERROR
            );
        }

        pendingParams.current = p;
        setParams(p);
    }, []);

    const injectedBridgeConnectionRef =
        useInjectedBridgeConnectionSubscription(onNewParamsReceived);
    const [tkMobileUrl, setTkMobileUrl] = useState<{
        url: string;
        unsupportedLinkError?: string;
    } | null>(null);
    const { mutateAsync, reset } = useDeeplinkHandlers({
        hideLoadingToast: true,
        hideErrorToast: true,
        withBattery: true
    });
    const { onClose: closeTonTransaction } = useTonTransactionNotification();

    const { mutateAsync: responseHttpConnectionAsync, reset: responseReset } =
        useCompleteHttpConnection();
    const { mutateAsync: responseInjectedConnectionAsync, reset: injectedResponseReset } =
        useCompleteInjectedConnection();

    const handlerClose = async (
        result:
            | {
                  replyItems: TonConnectEventPayload;
                  manifest: DAppManifest;
                  account: Account;
                  walletId: WalletId;
              }
            | null
            | TonConnectError
    ) => {
        setTkMobileUrl(null);
        // A closed sheet can still finish signing: its late answer belongs to nobody now.
        if (!params || pendingParams.current !== params) return;

        responseReset();
        injectedResponseReset();
        if (params.type === 'injected') {
            try {
                if (!injectedBridgeConnectionRef.current?.resolve) {
                    throw new Error('Injected bridge not found');
                }
                await responseInjectedConnectionAsync({
                    params,
                    result,
                    sendBridgeResponse: injectedBridgeConnectionRef.current.resolve
                });
            } finally {
                onNewParamsReceived(null);
                await CapacitorDappBrowser.setIsMainViewInFocus('tc-connect', false);
            }
        } else {
            try {
                await responseHttpConnectionAsync({ params, result });
            } finally {
                if (pendingParams.current === params) onNewParamsReceived(null);
                await tonConnectSSE.reconnect();
            }
        }
    };

    const notifyError = useToast();
    const trackDeeplinkOpen = useTrackDeeplinkOpen();

    useEffect(() => {
        return subscribeToTonOrTonConnectUrlOpened(async (url: string, isColdStart: boolean) => {
            trackDeeplinkOpen(url, isColdStart);
            reset();

            let unsupportedLinkError = undefined;
            try {
                onNewParamsReceived(await mutateAsync(url));
            } catch (e) {
                unsupportedLinkError =
                    e instanceof TonAddressNetworkMismatchError
                        ? t('address_network_mismatch')
                        : errorMessage(e);
            }

            const modifiedUrl = modifyLinkScheme(url);
            if (modifiedUrl) {
                setTkMobileUrl({ url: modifiedUrl, unsupportedLinkError });
                setTimeout(() => setTkMobileUrl(null), 5000);
            } else if (unsupportedLinkError) {
                notifyError(unsupportedLinkError);
            }
        });
    }, [reset, onNewParamsReceived, mutateAsync, notifyError, trackDeeplinkOpen, t]);

    return (
        <>
            <PairSignerLinkPrompt />
            <TonConnectNotification
                origin={params?.type === 'injected' ? params.webViewOrigin : undefined}
                params={params ?? null}
                handleClose={handlerClose}
            />
            <RedirectToTonkeeperMobile
                isOpen={!!tkMobileUrl}
                unsupportedLinkError={tkMobileUrl?.unsupportedLinkError}
                onClick={confirmed => {
                    setTkMobileUrl(null);
                    if (tkMobileUrl && confirmed) {
                        onNewParamsReceived(null);
                        closeTonTransaction();
                        sdk.openPage(tkMobileUrl.url);
                    }
                }}
            />
        </>
    );
};

const modifyLinkScheme = (link: string) => {
    try {
        const [protocol, body] = link.split('://');
        switch (protocol) {
            case 'tonkeeper':
            case 'ton':
                if (body.startsWith('swap')) {
                    return null;
                }

                return `${tonkeeperMobileTonDeeplinkScheme}://${body}`;
            case 'tonkeeper-tc':
            case 'tc':
                return `${tonkeeperMobileTonConnectDeeplinkScheme}://${body}`;
            case 'https':
            case 'http': {
                const u = new URL(link);
                if (u.pathname.startsWith('/ton-connect')) {
                    return `${tonkeeperMobileTonConnectDeeplinkScheme}://${
                        link.split('ton-connect')[1]
                    }`;
                } else if (isSwapPath(u.pathname)) {
                    return null;
                } else {
                    return `${tonkeeperMobileTonDeeplinkScheme}://${u.pathname.slice(1)}${
                        u.search
                    }`;
                }
                return '';
            }
            default:
                return null;
        }
    } catch (e) {
        console.error(e);
        return null;
    }
};

const isSwapPath = (pathname: string) => {
    let paths = pathname.split('/').slice(1);
    if (paths[0] === 'pro') {
        paths = paths.slice(1);
    }

    return paths.length === 1 && paths[0] === 'swap';
};
