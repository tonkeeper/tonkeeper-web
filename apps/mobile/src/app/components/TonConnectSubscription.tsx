import { TonConnectRequestNotification } from '@tonkeeper/uikit/dist/components/connect/TonConnectRequestNotification';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    tonConnectAppManuallyDisconnected$,
    useAppTonConnectConnections,
    useDisconnectInjectedTonConnectAppFromAllWallets,
    useDisconnectTonConnectAppFromActiveWallet
} from '@tonkeeper/uikit/dist/state/tonConnect';
import {
    RpcMethod,
    SEND_TRANSACTION_ERROR_CODES,
    TonConnectAppRequestPayload,
    WalletResponse
} from '@tonkeeper/core/dist/entries/tonConnect';
import {
    subscribeToHttpTonConnectDisconnect,
    subscribeToHttpTonConnectRequest,
    tonConnectSSE
} from '../../libs/ton-connect/capacitor-http-connector';
import { useActiveWallet } from '@tonkeeper/uikit/dist/state/wallet';
import { useQueryClient } from '@tanstack/react-query';
import { QueryKey } from '@tonkeeper/uikit/dist/libs/queryKey';
import { useTonConnectHttpResponseMutation } from '@tonkeeper/uikit/dist/components/connect/connectHook';
import { capacitorTonConnectInjectedConnector } from '../../libs/ton-connect/capacitor-injected-connector';
import {
    isAccountConnectionHttp,
    isAccountConnectionInjected
} from '@tonkeeper/core/dist/service/tonConnect/connectionService';
import {
    isRequestHandled,
    markRequestHandled
} from '@tonkeeper/core/dist/service/tonConnect/handledRequests';
import { CapacitorDappBrowser } from '../../libs/plugins/dapp-browser-plugin';
import { TonConnectError } from '@tonkeeper/core/dist/entries/exception';

const useInjectedBridgeRequestsSubscription = (
    acceptRequest: (
        params: TonConnectAppRequestPayload,
        onAccepted: () => Promise<void>
    ) => Promise<void>
) => {
    const ref = useRef<{
        resolve: (value: WalletResponse<RpcMethod>) => void;
        reject: (reason?: unknown) => void;
    } | null>(null);
    useEffect(() => {
        capacitorTonConnectInjectedConnector.setRequestsHandler(
            (request: TonConnectAppRequestPayload, onAccepted: () => Promise<void>) => {
                return new Promise<WalletResponse<RpcMethod>>(async (resolve, reject) => {
                    try {
                        await acceptRequest(request, onAccepted);
                    } catch (e) {
                        reject(e);
                        return;
                    }
                    // Only the request on screen owns the answer: it must not go to another dApp.
                    ref.current = { resolve, reject };
                    await CapacitorDappBrowser.setIsMainViewInFocus('tc-action', true);
                });
            }
        );
    }, [acceptRequest]);

    return ref;
};

const useInjectedBridgeDisconnectSubscription = (
    onDisconnect: (app: { origin: string }) => void
) => {
    useEffect(
        () =>
            capacitorTonConnectInjectedConnector.setDisconnectHandler(origin =>
                onDisconnect({ origin })
            ),
        [onDisconnect]
    );
};

export const TonConnectSubscription = () => {
    const [request, setRequest] = useState<TonConnectAppRequestPayload | undefined>(undefined);
    /** Set as soon as a request is accepted; one request is confirmed at a time. */
    const pendingRequest = useRef<TonConnectAppRequestPayload | undefined>(undefined);

    const { mutate: disconnectHttp } = useDisconnectTonConnectAppFromActiveWallet({
        skipEmit: true
    });
    const { mutate: disconnectInjected } = useDisconnectInjectedTonConnectAppFromAllWallets({
        skipEmit: true
    });
    const { data: appConnections } = useAppTonConnectConnections();
    const wallet = useActiveWallet();
    const activeWalletConnections = useMemo(
        () => appConnections?.find(c => c.wallet.id === wallet.id)?.connections,
        [appConnections, wallet.id]
    );
    const queryClient = useQueryClient();

    const onTransaction = useCallback(
        async (r: TonConnectAppRequestPayload, onAccepted?: () => Promise<void>) => {
            if (r.connection.type === 'http' && isRequestHandled(r.connection, r.id)) {
                return;
            }
            if (pendingRequest.current) {
                throw new TonConnectError(
                    'Another request is in progress',
                    SEND_TRANSACTION_ERROR_CODES.BAD_REQUEST_ERROR
                );
            }
            pendingRequest.current = r;

            try {
                await onAccepted?.();
                await queryClient.invalidateQueries([QueryKey.account]);
            } catch (e) {
                pendingRequest.current = undefined;
                throw e;
            }
            setRequest(r);
        },
        [queryClient]
    );

    const injectedBridgeResponseRef = useInjectedBridgeRequestsSubscription(onTransaction);

    useInjectedBridgeDisconnectSubscription(disconnectInjected);

    useEffect(() => subscribeToHttpTonConnectRequest(r => onTransaction(r)), [onTransaction]);

    useEffect(
        () => subscribeToHttpTonConnectDisconnect(c => disconnectHttp({ connection: c })),
        [disconnectHttp]
    );

    useEffect(() => {
        return tonConnectAppManuallyDisconnected$.subscribe(value => {
            const connections = Array.isArray(value) ? value : [value];
            const httpConnections = connections.filter(isAccountConnectionHttp);
            const injectedConnections = connections.filter(isAccountConnectionInjected);

            if (httpConnections.length > 0) {
                tonConnectSSE.sendDisconnect(httpConnections);
            }

            if (injectedConnections.length > 0) {
                capacitorTonConnectInjectedConnector.sendDisconnect(injectedConnections);
            }
        });
    }, []);

    useEffect(() => {
        if (
            activeWalletConnections &&
            JSON.stringify(activeWalletConnections) !==
                JSON.stringify(tonConnectSSE.currentConnections)
        ) {
            tonConnectSSE.reconnect();
        }
    }, [activeWalletConnections]);

    const { mutateAsync: responseAsync } = useTonConnectHttpResponseMutation();
    const handleClose = useCallback(
        async (response: WalletResponse<RpcMethod>) => {
            // A closed sheet can still finish signing: its late answer belongs to nobody now.
            if (!request || pendingRequest.current !== request) {
                return;
            }

            if (request.connection.type === 'injected') {
                try {
                    if (!injectedBridgeResponseRef.current) {
                        throw new Error('injectedBridgeResponseRef.current is null');
                    }
                    injectedBridgeResponseRef.current.resolve(response);
                    injectedBridgeResponseRef.current = null;
                    return;
                } finally {
                    setRequest(undefined);
                    pendingRequest.current = undefined;
                    await CapacitorDappBrowser.setIsMainViewInFocus('tc-action', false);
                }
            } else {
                try {
                    await responseAsync({ connection: request.connection, response });
                } finally {
                    markRequestHandled(request.connection, request.id);
                    if (pendingRequest.current === request) {
                        setRequest(undefined);
                        pendingRequest.current = undefined;
                    }
                }
            }
        },
        [responseAsync, request, injectedBridgeResponseRef]
    );

    return <TonConnectRequestNotification request={request} handleClose={handleClose} />;
};
