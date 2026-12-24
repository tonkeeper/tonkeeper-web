import { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useAppContext } from '../hooks/appContext';
import { useAppSdk } from '../hooks/appSdk';
import { useTranslation } from '../hooks/translation';
import { FullHeightBlock, Notification } from './Notification';
import { ScanQR } from './shared/ScanQR';
import { cameraStatus$ } from '../libs/cameraStatus';

const Block = styled.div`
    margin: 0 -1rem;
    width: calc(100% + 2rem);
`;

const QrScanner = () => {
    const onStarted = useCallback(() => cameraStatus$.next({ error: undefined }), []);
    const [scanId, setScanId] = useState<number | undefined>(undefined);
    const sdk = useAppSdk();
    const { standalone } = useAppContext();
    const { t } = useTranslation();

    useEffect(() => {
        const handler = (options: { method: 'scan'; id?: number | undefined }) => {
            setScanId(options.id);
        };
        sdk.uiEvents.on('scan', handler);
        return () => {
            sdk.uiEvents.off('scan', handler);
        };
    }, [sdk.uiEvents]);

    const onCancel = () => {
        setScanId(undefined);
    };

    const onScan = useMemo(() => {
        return (data: string) => {
            sdk.uiEvents.emit('response', {
                method: 'response',
                id: scanId,
                params: data
            });
            setScanId(undefined);
        };
    }, [sdk, scanId, setScanId]);

    const isOpen = scanId !== undefined;

    const Content = useCallback(() => {
        return (
            <FullHeightBlock standalone={standalone}>
                <Block>
                    {isOpen && (
                        <ScanQR
                            onScan={onScan}
                            onStarted={onStarted}
                            onError={e => {
                                cameraStatus$.next({ error: e });
                                sdk.uiEvents.emit('copy', {
                                    method: 'copy',
                                    id: scanId,
                                    params: e.message
                                });
                            }}
                        />
                    )}
                </Block>
            </FullHeightBlock>
        );
    }, [isOpen, onScan, onStarted, standalone, scanId, sdk.uiEvents]);

    return (
        <Notification isOpen={isOpen} handleClose={onCancel} title={t('scan_qr_title')} topMost>
            {Content}
        </Notification>
    );
};

export default QrScanner;
