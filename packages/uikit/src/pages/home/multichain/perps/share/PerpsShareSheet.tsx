import { FC, useEffect, useState } from 'react';

import { useTranslation } from '../../../../../hooks/translation';
import { useToast } from '../../../../../hooks/useNotification';
import { useIsFullWidthMode } from '../../../../../hooks/useIsFullWidthMode';
import IcArrowDown16 from '../../../../../icons/components/IcArrowDown16';
import IcCopy16 from '../../../../../icons/components/IcCopy16';
import IcShareArrow16 from '../../../../../icons/components/IcShareArrow16';
import { Button } from '../../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../../primitives/Modal';
import {
    PERPS_SHARE_CARD_HEIGHT,
    PERPS_SHARE_CARD_WIDTH,
    PerpsShareCardContent,
    PerpsShareCardStyle,
    drawPerpsShareCard
} from './drawPerpsShareCard';

const cssVariable = (name: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const cardStyle = (): PerpsShareCardStyle => ({
    fontFamily: getComputedStyle(document.body).fontFamily,
    background: cssVariable('--tk-background-content'),
    tint: cssVariable('--tk-background-content-tint'),
    textPrimary: cssVariable('--tk-text-primary'),
    textSecondary: cssVariable('--tk-text-secondary'),
    accentGreen: cssVariable('--tk-accent-green'),
    accentRed: cssVariable('--tk-accent-red')
});

const pngOf = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
    new Promise(resolve => canvas.toBlob(resolve, 'image/png'));

/**
 * `Share position`: the card as an image. On a phone one button hands it to
 * the system's share sheet, or saves it where there is none; on desktop,
 * where an image is pasted rather than shared, Copy and Download.
 */
export const PerpsShareSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    content: PerpsShareCardContent;
    /** The image's file name, without the extension. */
    fileName: string;
}> = ({ isOpen, onClose, content, fileName }) => {
    const { t } = useTranslation();
    const desktop = useIsFullWidthMode();
    const toast = useToast();
    // The modal mounts its content a render after it opens, so the canvas is
    // kept in state: drawing starts when the element appears.
    const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
    const [drawn, setDrawn] = useState(false);
    const contentKey = JSON.stringify(content);

    useEffect(() => {
        if (!canvas) return;
        let stale = false;
        setDrawn(false);
        drawPerpsShareCard(canvas, content, cardStyle()).then(() => {
            if (!stale) setDrawn(true);
        });
        return () => {
            stale = true;
        };
        // The content is compared by value: the caller builds it on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canvas, contentKey]);

    const download = (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${fileName}.png`;
        link.click();
        URL.revokeObjectURL(url);
    };

    const share = async () => {
        const blob = canvas && (await pngOf(canvas));
        if (!blob) return;
        const file = new File([blob], `${fileName}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
            // Dismissing the system sheet rejects; there is nothing to report.
            await navigator.share({ files: [file] }).catch(() => undefined);
            return;
        }
        download(blob);
    };

    const copy = async () => {
        const blob = canvas && (await pngOf(canvas));
        if (!blob) return;
        try {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            toast(t('copied'));
        } catch {
            // A browser that cannot put an image on the clipboard still gets the file.
            download(blob);
        }
    };

    const saveFile = async () => {
        const blob = canvas && (await pngOf(canvas));
        if (blob) download(blob);
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            topBarTitle={t('perps_share_title')}
            variant={desktop ? 'alert' : 'content'}
        >
            <div className="flex justify-center pb-4">
                <canvas
                    ref={setCanvas}
                    role="img"
                    aria-label={`${content.name} ${content.tags.join(' ')} ${content.result}`}
                    className="w-full rounded-medium bg-backgroundContent"
                    style={{
                        maxWidth: PERPS_SHARE_CARD_WIDTH,
                        aspectRatio: `${PERPS_SHARE_CARD_WIDTH} / ${PERPS_SHARE_CARD_HEIGHT}`
                    }}
                />
            </div>

            <ModalFooterPortal>
                <ModalFooter>
                    {desktop ? (
                        <div className="flex gap-2">
                            <Button
                                variant="secondary"
                                size="large"
                                className="flex-1"
                                disabled={!drawn}
                                leftIcon={<IcCopy16 className="size-4" />}
                                onClick={copy}
                            >
                                {t('perps_share_copy')}
                            </Button>
                            <Button
                                variant="secondary"
                                size="large"
                                className="flex-1"
                                disabled={!drawn}
                                leftIcon={<IcArrowDown16 className="size-4" />}
                                onClick={saveFile}
                            >
                                {t('perps_share_download')}
                            </Button>
                        </div>
                    ) : (
                        <Button
                            variant="secondary"
                            size="large"
                            fullWidth
                            disabled={!drawn}
                            leftIcon={<IcShareArrow16 className="size-4" />}
                            onClick={share}
                        >
                            {t('perps_position_share')}
                        </Button>
                    )}
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
