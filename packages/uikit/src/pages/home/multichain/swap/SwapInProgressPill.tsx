import { FC, useEffect, useRef, useState } from 'react';
import { MultichainActivity } from '@tonkeeper/core/dist/service/multichainActivityService';

import { useTranslation } from '../../../../hooks/translation';
import { cn } from '../../../../libs/css';
import { useMultichainActivity } from '../../../../state/multichain/useMultichainActivity';
import IcCheckmarkCircle28 from '../../../../icons/components/IcCheckmarkCircle28';
import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';
import IcClose16 from '../../../../icons/components/IcClose16';
import IcXmarkCircle32 from '../../../../icons/components/IcXmarkCircle32';
import { displayTokenSymbol, formatHistoryAmount } from '../history/multichain-history-utils';
import { TokenCircle, useActivityTokenImage } from '../history/MultichainHistoryDetailParts';
import { SwapDetailsModal } from './SwapDetailsModal';

/** How long the result of a swap stays before the status leaves, as on the native apps. */
export const SWAP_OUTCOME_VISIBLE_MS = 2000;
const LEAVE_MS = 200;

type Outcome = 'success' | 'error';

/**
 * Transactions of the swaps whose in-flight status was closed. Kept outside the component: the
 * home screen unmounts on every tab change, and a closed status must not come back with it.
 */
const dismissedTxIds = new Set<string>();

const isFailed = (activity: MultichainActivity): boolean =>
    activity.status === 'failed' || activity.status === 'dropped';

/**
 * Status of the latest swap, pinned over the home screen: in flight, then its
 * result for a moment. It opens the swap's details. Closed in flight, it comes
 * back only with the result, as on the native apps.
 */
export const SwapInProgressPill: FC<{ className?: string }> = ({ className }) => {
    const { data } = useMultichainActivity({ activityType: 'swap' });
    const latest = data?.pages
        .flatMap(page => page.activities)
        .find(activity => activity.activityType === 'swap');
    return <SwapInProgressPillView activity={latest} className={className} />;
};

export const SwapInProgressPillView: FC<{
    activity: MultichainActivity | undefined;
    className?: string;
}> = ({ activity, className }) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const image = useActivityTokenImage(activity?.outToken);
    const pending = activity?.status === 'pending';
    const failed = !!activity && isFailed(activity);
    const known = !!activity;

    // Only a swap that was seen in flight reports its result: a swap that had
    // settled before the screen opened is history, not news.
    const sawPending = useRef(false);
    const [outcome, setOutcome] = useState<Outcome>();
    const [leaving, setLeaving] = useState(false);
    useEffect(() => {
        if (pending) {
            sawPending.current = true;
            setOutcome(undefined);
            setLeaving(false);
            return;
        }
        if (!sawPending.current || !known) return;
        sawPending.current = false;
        setOutcome(failed ? 'error' : 'success');
        const leave = setTimeout(() => setLeaving(true), SWAP_OUTCOME_VISIBLE_MS);
        const hide = setTimeout(() => {
            setOutcome(undefined);
            setLeaving(false);
        }, SWAP_OUTCOME_VISIBLE_MS + LEAVE_MS);
        return () => {
            clearTimeout(leave);
            clearTimeout(hide);
        };
    }, [pending, failed, known]);

    const dismissed = !!activity?.txIds.some(id => dismissedTxIds.has(id));
    const dismiss = () => {
        activity?.txIds.forEach(id => dismissedTxIds.add(id));
        setLeaving(true);
        setTimeout(() => setLeaving(false), LEAVE_MS);
    };

    const visible = (pending && (!dismissed || leaving)) || !!outcome;
    if (!activity || (!visible && !open)) return null;

    const title = pending
        ? t('multichain_history_swapping')
        : outcome === 'error'
        ? t('multichain_swap_status_failed')
        : t('multichain_swap_status_swapped');
    const accent = outcome === 'error' ? 'text-accentOrange' : 'text-accentGreen';

    return (
        <>
            {visible && (
                // Zero height: the status floats over the page and moves nothing. The hover
                // highlight is translucent, so it is laid over the fill rather than replacing it.
                <div
                    className={cn('pointer-events-none sticky flex h-0 justify-center', className)}
                >
                    <div
                        className={cn(
                            'pointer-events-auto relative flex h-14 min-w-0 max-w-full shrink-0 items-center gap-2 rounded-full bg-backgroundContentTint px-3 py-2 shadow-[0_4px_4px_rgba(0,0,0,0.04)] transition-colors duration-100 hover:bg-[linear-gradient(var(--tk-background-highlighted),var(--tk-background-highlighted))]',
                            leaving
                                ? 'animate-snackbar-out motion-reduce:animate-none'
                                : 'animate-snackbar-in motion-reduce:animate-snackbar-fade'
                        )}
                    >
                        <button
                            type="button"
                            // Remounts on a state change, so the new icon and title fade in.
                            key={outcome ?? 'pending'}
                            aria-label={pending ? t('multichain_swap_in_progress') : title}
                            onClick={() => setOpen(true)}
                            className={cn(
                                // The whole pill is the tap target, not only the text.
                                'flex min-w-0 cursor-pointer items-center gap-3 after:absolute after:inset-0 after:rounded-full',
                                outcome === 'error'
                                    ? 'animate-snackbar-shake motion-reduce:animate-snackbar-fade'
                                    : 'animate-snackbar-fade'
                            )}
                        >
                            {outcome ? (
                                <span
                                    className={cn(
                                        'relative flex size-8 shrink-0 animate-snackbar-status-icon items-center justify-center motion-reduce:animate-none',
                                        accent
                                    )}
                                >
                                    <span className="absolute inset-0 rounded-full bg-current opacity-[0.12]" />
                                    {outcome === 'error' ? (
                                        <IcXmarkCircle32 className="relative size-5" />
                                    ) : (
                                        <IcCheckmarkCircle28 className="relative size-5" />
                                    )}
                                </span>
                            ) : (
                                <TokenCircle
                                    src={image}
                                    chain={activity.fromChain}
                                    className="size-8 shrink-0"
                                />
                            )}
                            <span className="flex min-w-0 flex-col items-start">
                                <span className="max-w-full truncate text-label2 text-textPrimary">
                                    {title}
                                </span>
                                <span className="max-w-full truncate text-body2 text-textSecondary">
                                    {formatHistoryAmount(
                                        activity.outAmount ?? '0',
                                        activity.outToken?.decimals ?? 0
                                    )}{' '}
                                    {activity.outToken ? displayTokenSymbol(activity.outToken) : ''}
                                </span>
                            </span>
                        </button>
                        {outcome ? (
                            <IcChevronRight16 className="size-4 shrink-0 text-iconSecondary" />
                        ) : (
                            <button
                                type="button"
                                aria-label={t('close')}
                                onClick={dismiss}
                                className="relative z-10 -m-2 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-iconSecondary transition-colors duration-100 hover:text-iconPrimary"
                            >
                                <IcClose16 className="size-4" />
                            </button>
                        )}
                        {pending && (
                            <>
                                <span
                                    aria-hidden
                                    className="pointer-events-none absolute inset-0 rounded-full border-[1.5px] border-white/[0.08]"
                                />
                                {/* A beam runs along the border while the swap is in flight. Mask longhands
                                    only: the `mask` shorthand resets mask-composite, and the beam then fills
                                    the whole pill. */}
                                <span
                                    aria-hidden
                                    className="pointer-events-none absolute inset-0 overflow-hidden rounded-full p-[2px] [mask-clip:content-box,border-box] [mask-composite:exclude] [mask-image:linear-gradient(#000,#000),linear-gradient(#000,#000)] motion-reduce:hidden"
                                >
                                    <span className="absolute left-1/2 top-1/2 -ml-80 -mt-80 size-[640px] animate-snackbar-beam bg-[conic-gradient(from_90deg,transparent_0%,rgba(255,255,255,0.85)_1.5%,rgba(255,255,255,0.28)_12%,transparent_50%,transparent_100%)]" />
                                </span>
                            </>
                        )}
                        {outcome && (
                            <span
                                aria-hidden
                                className={cn(
                                    'pointer-events-none absolute inset-0 animate-snackbar-ring rounded-full border-[1.5px] border-current opacity-0 motion-reduce:hidden',
                                    accent,
                                    outcome === 'error' && '[--tk-snackbar-ring-peak:0.8]'
                                )}
                            />
                        )}
                    </div>
                </div>
            )}
            <SwapDetailsModal activity={activity} isOpen={open} onClose={() => setOpen(false)} />
        </>
    );
};
