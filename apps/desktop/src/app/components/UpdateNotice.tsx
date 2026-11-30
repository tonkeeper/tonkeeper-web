import { FC, ReactNode, useEffect, useState } from 'react';
import { useAppSdk } from '@tonkeeper/uikit/dist/hooks/appSdk';
import { useTranslation } from '@tonkeeper/uikit/dist/hooks/translation';
import { Button } from '@tonkeeper/uikit/dist/primitives/Button';
import type { PendingUpdate } from '../../electron/pendingUpdate';
import { sendBackground } from '../../libs/backgroudService';

const usePendingUpdate = () => {
    const [update, setUpdate] = useState<PendingUpdate | null>(null);

    useEffect(() => {
        let active = true;
        let pushed = false;

        const unsubscribe = window.backgroundApi.onUpdateState(value => {
            pushed = true;
            setUpdate(value);
        });

        // The main process keeps the state: a renderer that starts after the update was reported
        // gets no event for it.
        sendBackground<PendingUpdate | null>({ king: 'update-state-get' })
            .then(value => {
                if (active && !pushed) setUpdate(value);
            })
            .catch(e => console.error(e));

        return () => {
            active = false;
            unsubscribe();
        };
    }, []);

    return update;
};

const UpdateNoticeBody: FC<{ update: PendingUpdate }> = ({ update }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const [installing, setInstalling] = useState(false);

    const restart = () => {
        setInstalling(true);
        sendBackground<boolean>({ king: 'update-install' })
            .then(started => {
                if (!started) setInstalling(false);
            })
            .catch(e => {
                console.error(e);
                setInstalling(false);
            });
    };

    return (
        <div
            className="flex select-none flex-col gap-3"
            title={
                update.kind === 'restart'
                    ? t('desktop_update_ready_description')
                    : t('desktop_update_available_description', { version: update.version })
            }
        >
            <div className="flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-accentBlue" />
                <span className="min-w-0 text-label2 text-textPrimary">
                    {t(
                        update.kind === 'restart'
                            ? 'desktop_update_ready_title'
                            : 'desktop_update_available_title'
                    )}
                </span>
            </div>
            {update.kind === 'restart' ? (
                <Button
                    size="small"
                    variant="primaryBlue"
                    fullWidth
                    loading={installing}
                    onClick={restart}
                >
                    {t('desktop_update_restart')}
                </Button>
            ) : (
                <Button
                    size="small"
                    variant="primaryBlue"
                    fullWidth
                    onClick={() => sdk.openPage(update.url)}
                >
                    {t('desktop_update_download')}
                </Button>
            )}
        </div>
    );
};

/**
 * A pending app update as the last card of the multichain sidebar. It stays for as long as the
 * update is pending and has no way to be put off: it sits outside the page, so it is never in the
 * way of the work.
 */
export const SidebarUpdateCard: FC = () => {
    const update = usePendingUpdate();
    if (!update) return null;

    return (
        <div role="status" className="shrink-0 rounded-medium bg-backgroundContent p-4">
            <UpdateNoticeBody update={update} />
        </div>
    );
};

/**
 * The legacy sidebar with the same notice under it. The sidebar sets its own width, and the
 * notice takes that width without adding to it.
 */
export const SidebarWithUpdateNotice: FC<{ children: ReactNode }> = ({ children }) => {
    const update = usePendingUpdate();

    return (
        <div className="flex h-full flex-col">
            <div className="min-h-0 flex-1">{children}</div>
            {update && (
                <div
                    role="status"
                    className="box-border w-0 min-w-full border-0 border-r border-solid border-backgroundContentAttention bg-backgroundContent px-2 pb-2"
                >
                    <div className="rounded-small bg-backgroundContentTint p-3">
                        <UpdateNoticeBody update={update} />
                    </div>
                </div>
            )}
        </div>
    );
};
