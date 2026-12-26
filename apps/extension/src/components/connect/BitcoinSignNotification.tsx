import { FC, useMemo, useRef, useState } from 'react';
import { AccountMultichain } from '@tonkeeper/core/dist/entries/account';
import { decodeBitcoinAddress, BITCOIN_MAINNET } from '@tonkeeper/core/dist/service/walletConnect/wcBitcoinRequest';
import { decodeSessionRequest } from '@tonkeeper/core/dist/service/walletConnect/wcRequestTypes';
import { executeWalletConnectRequest } from '@tonkeeper/core/dist/service/walletConnect/wcExecutors';
import { Button } from '@tonkeeper/uikit/dist/primitives/Button';
import { Modal, ModalFooter, ModalFooterPortal } from '@tonkeeper/uikit/dist/primitives/Modal';
import { useAppSdk } from '@tonkeeper/uikit/dist/hooks/appSdk';
import { useAccountsState, useActiveAccount } from '@tonkeeper/uikit/dist/state/wallet';
import type { BitcoinProofRequestData } from '../../libs/event';

const bitcoinAddress = (account?: AccountMultichain): string | undefined => {
    const wallet = account?.getWalletByChain('btc');
    if (!wallet || !('chain' in wallet) || wallet.chain !== 'btc' ||
        wallet.derivationPath !== "m/84'/0'/0'/0/0") return undefined;
    try {
        decodeBitcoinAddress(wallet.rawAddress);
        return wallet.rawAddress;
    } catch {
        return undefined;
    }
};

/** Both connection and message signing need their own explicit approval. */
export const BitcoinSignNotification: FC<{
    id: number;
    origin: string;
    data: BitcoinProofRequestData;
    onResult: (result: unknown) => void;
    onReject: () => void;
    onSending: () => void;
}> = ({ id, origin, data, onResult, onReject, onSending }) => {
    const sdk = useAppSdk();
    const accounts = useAccountsState();
    const active = useActiveAccount();
    const account = data.action === 'connect'
        ? (active.type === 'multichain' ? active : undefined)
        : accounts?.find((a): a is AccountMultichain => a.type === 'multichain' && a.id === data.accountId);
    const address = bitcoinAddress(account);
    const [busy, setBusy] = useState(false);
    const signing = useRef(false);

    const decoded = useMemo(() => data.action === 'sign' ? decodeSessionRequest({
        id, topic: origin,
        params: {
            chainId: BITCOIN_MAINNET,
            request: { method: 'signMessage', params: data.payload }
        }
    }) : undefined, [id, origin, data]);
    const request = decoded?.ok && decoded.payload.kind === 'bitcoin_signMessage'
        ? decoded.payload : undefined;
    const allowed = !!account && !!address && (data.action === 'connect' ||
        (!!request && request.address === address && data.address === address));
    const confirm = async () => {
        if (!allowed || !account || !address || signing.current) return;
        signing.current = true;
        setBusy(true);
        onSending();
        try {
            if (data.action === 'connect') {
                onResult({ accountId: account.id, address });
            } else if (request) {
                onResult(await executeWalletConnectRequest(sdk, account, request));
            }
        } catch {
            onReject();
        } finally {
            signing.current = false;
            setBusy(false);
        }
    };

    return (
        <Modal isOpen={true} onClose={() => { if (!signing.current) onReject(); }}
            heading={data.action === 'connect' ? 'Connect Bitcoin' : 'Bitcoin BIP-322'}
            subheading={origin}>
            <div className="flex flex-col gap-3 px-6 pb-2">
                <span className="break-all text-label2 text-textPrimary">{origin}</span>
                <span className="break-all text-label2 text-textPrimary">{address ?? 'No supported Bitcoin wallet'}</span>
                {request && (
                    <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', direction: 'ltr', unicodeBidi: 'isolate' }}>
                        {request.message}
                    </pre>
                )}
                <p>{data.action === 'connect' ? 'Share this Bitcoin address for one message-signing request.' :
                    'Ownership proof only. No funds will be transferred.'}</p>
            </div>
            <ModalFooterPortal>
                <ModalFooter>
                    <Button variant="primaryBlue" loading={busy} disabled={!allowed || busy} onClick={confirm}>
                        {data.action === 'connect' ? 'Connect Bitcoin' : 'Sign Bitcoin message'}
                    </Button>
                    <Button variant="secondary" disabled={busy} onClick={onReject}>Cancel</Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
