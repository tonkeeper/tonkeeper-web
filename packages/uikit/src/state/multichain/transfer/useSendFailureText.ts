import { useCallback } from 'react';
import BigNumber from 'bignumber.js';
import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';
import { EvmGaslessError } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessRelayer';
import { NotEnoughBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBalanceError';
import { NotEnoughBatteryBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBatteryBalanceError';
import {
    HttpBodyError,
    safeHttpReason,
    BATTERY_PENDING_MESSAGES_ERROR_KEY
} from '@tonkeeper/core/dist/utils/httpError';
import { isBroadcastOutcomeUnknown } from '@tonkeeper/core/dist/utils/broadcastOutcome';
import { chainKitFailureOf } from '@tonkeeper/core/dist/service/chainkit/chainKitErrors';
import { SwapOperationRefusedError } from '@tonkeeper/core/dist/service/chainkit/multichainSwapOperation';
import { SwapFeeRepricedError } from '@tonkeeper/core/dist/service/chainkit/multichainSwapExecution';

import { useTranslation } from '../../../hooks/translation';

const httpBodyErrorOf = (error: unknown): HttpBodyError | undefined => {
    for (let depth = 0, e = error; depth < 4 && e; depth++, e = (e as { cause?: unknown }).cause) {
        if (e instanceof HttpBodyError) return e;
    }
    return undefined;
};

/**
 * A failure after which the transfer may be on chain: it is never offered again, so a second
 * confirm cannot send it twice.
 */
export const isSendFinalError = (error: unknown): boolean =>
    error instanceof EvmGaslessError && (error.kind === 'final' || error.mayHaveBroadcast);

/**
 * The line a failed send or swap shows: the short balance or the node's own
 * rejection when chain-kit names one, the relayer's own reason for a refusal, the generic failure otherwise.
 * `failed` replaces the generic failure for a step that ran before anything was sent.
 */
export const useSendFailureText = () => {
    const { t } = useTranslation();
    return useCallback(
        (error: unknown, fee?: { symbol: string; decimals: number }, failed?: string): string => {
            if (isSendFinalError(error) || isBroadcastOutcomeUnknown(error)) {
                return t('send_may_have_been_sent');
            }
            if (error instanceof SwapOperationRefusedError) {
                return t('multichain_swap_operation_refused');
            }
            if (error instanceof SwapFeeRepricedError && fee) {
                const amount = new BigNumber(error.fee.toString()).shiftedBy(-fee.decimals);
                return t('send_fee_changed', { fee: `${formatAmount(amount)} ${fee.symbol}` });
            }
            if (error instanceof EvmGaslessError && error.kind === 'repriced') {
                return t('send_fee_changed', { fee: error.reason });
            }
            if (error instanceof EvmGaslessError && error.kind === 'rejected' && error.reason) {
                return error.reason;
            }
            if (error instanceof NotEnoughBalanceError) {
                return t('send_screen_steps_amount_insufficient_balance');
            }
            if (error instanceof NotEnoughBatteryBalanceError) {
                return t(error.translate);
            }
            const http = httpBodyErrorOf(error);
            if (http?.errorKey === BATTERY_PENDING_MESSAGES_ERROR_KEY) {
                return t('send_pending_previous_transaction');
            }
            const reason = http && safeHttpReason(http);
            if (reason) {
                return `${failed ?? t('send_failed')}. ${reason}`;
            }
            const failure = chainKitFailureOf(error);
            if (failure?.kind === 'insufficientFunds') {
                return t('send_screen_steps_amount_insufficient_balance');
            }
            if (failure?.kind === 'rejected' && failure.message) {
                return failure.message;
            }
            return failed ?? t('send_failed');
        },
        [t]
    );
};
