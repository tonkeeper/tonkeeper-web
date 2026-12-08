import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { placesPositionOrder } from '@tonkeeper/core/dist/service/perps/trading/perpsPendingModels';
import { PerpsSubmitResult } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingSubmit';
import { PerpsTradingErrorKind } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';
import { toPerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingErrorMapper';
import { settlePerpsOperation } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingSettle';

import { useTranslation } from '../../../../hooks/translation';
import { anyOfKeysParts, QueryKey } from '../../../../libs/queryKey';
import { notePerpsOwnFill } from '../../../../state/perps/perpsEventNotices';
import { openPerpsRegionSheet } from '../../../../state/perps/perpsRegionSheet';
import { trackPerpsTrade } from '../../../../state/perps/perpsTradeStatus';
import { usePerpsWaitMeasurement } from '../../../../state/perps/perpsWaitMetrics';
import { recoverPerpsJournal } from '../../../../state/perps/usePerpsTradingMaintenance';
import { usePerpsTrading } from '../../../../state/perps/usePerpsTrading';
import { perpsTradingErrorText, perpsTradingFailureText } from './open/perpsTradingErrorText';

const FINISHED: readonly PerpsTradingErrorKind[] = [
    'nothingToChange',
    'positionNotFound',
    'orderNotFound'
];

/**
 * Confirm on a Perps trade sheet: makes the account ready to trade on this
 * device (the password, and the key registration when Lighter does not hold
 * the key), sends the operation, and on the venue's yes calls `onDone`
 * and puts the operation on the status toast until it settles. A refusal
 * stays on the sheet as `error`; an operation that may have reached the venue
 * is read back, never sent again: with a toast the sheet closes and the toast
 * says the order is being checked until the journal settles it.
 */
export const usePerpsTradeSubmit = (args: {
    send: () => Promise<PerpsSubmitResult>;
    /**
     * Read when the operation is sent, so it can name what the venue priced.
     * Without it the operation settles off screen with no toast.
     */
    toast?: () => { pending: string; done: string; failed: string };
    /** Text for a failure that has none of its own. */
    failed?: string;
    /** Text for a refused order whose leverage change went through, by the refusal. */
    leverageChanged?: (kind: PerpsTradingErrorKind) => string;
    /** Runs when the operation was refused or failed, before the sheet shows the error. */
    onFailed?: (kind: PerpsTradingErrorKind) => void;
    onDone: () => void;
}) => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const { service, ensureTradingKey } = usePerpsTrading();
    const measureWait = usePerpsWaitMeasurement();
    const [error, setError] = useState<string>();

    const submit = useMutation(async () => {
        if (!service) return;
        setError(undefined);
        try {
            await ensureTradingKey();
        } catch {
            return;
        }
        const reportWait = measureWait();
        let result: PerpsSubmitResult;
        try {
            result = await args.send();
        } catch (e) {
            result = { kind: 'failed', error: await toPerpsTradingError(e) };
        }
        if (result.kind === 'failed') {
            // Already as asked, or gone meanwhile: nothing is left for this sheet to do.
            if (FINISHED.includes(result.error.kind)) {
                args.onDone();
                return;
            }
            if (result.error.kind === 'regionUnavailable') {
                args.onDone();
                openPerpsRegionSheet({ source: 'backend', flow: 'trade' });
                return;
            }
            args.onFailed?.(result.error.kind);
            setError(
                result.leverageChanged && args.leverageChanged
                    ? args.leverageChanged(result.error.kind)
                    : perpsTradingFailureText(result.error, t, args.failed)
            );
            return;
        }
        notePerpsOwnFill(result.pending);
        const refresh = () =>
            queryClient.invalidateQueries(
                anyOfKeysParts(QueryKey.perpsAccount, QueryKey.perpsPositions)
            );
        const settle = settlePerpsOperation(service, result.pending);
        reportWait(result.pending, settle);
        settle.finally(() => {
            refresh();
            recoverPerpsJournal(service, queryClient);
        });
        refresh();
        const toast = args.toast?.();
        if (toast) {
            trackPerpsTrade({
                operationId: result.pending.operationId,
                pendingText: toast.pending,
                doneText: toast.done,
                checkingText: t('perps_toast_checking_order'),
                notPlacedText: t('perps_toast_order_not_placed'),
                unanswered: result.kind === 'submitUnknown',
                silentOnPartialFill: placesPositionOrder(result.pending.payload),
                failedText: failure => perpsTradingErrorText(failure.kind, t, toast.failed),
                settle
            });
        }
        if (result.kind === 'submitUnknown' && !toast) {
            setError(perpsTradingErrorText('submitUnknown', t));
            return;
        }
        args.onDone();
    });

    return { submit: () => submit.mutate(), isSubmitting: submit.isLoading, error };
};
