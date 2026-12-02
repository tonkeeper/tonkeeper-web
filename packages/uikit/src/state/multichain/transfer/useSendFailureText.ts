import { useCallback } from 'react';
import { EvmGaslessError } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessRelayer';
import { chainKitFailureOf } from '@tonkeeper/core/dist/service/chainkit/chainKitErrors';

import { useTranslation } from '../../../hooks/translation';

/**
 * A failure after which the transfer may be on chain: it is never offered again, so a second
 * confirm cannot send it twice.
 */
export const isSendFinalError = (error: unknown): boolean =>
    error instanceof EvmGaslessError && (error.kind === 'final' || error.mayHaveBroadcast);

/**
 * The line a failed send or swap shows: the short balance or the node's own
 * rejection when chain-kit names one, the relayer's own reason for a refusal, the generic failure otherwise.
 */
export const useSendFailureText = () => {
    const { t } = useTranslation();
    return useCallback(
        (error: unknown): string => {
            if (isSendFinalError(error)) {
                return t('send_may_have_been_sent');
            }
            if (error instanceof EvmGaslessError && error.kind === 'repriced') {
                return t('send_fee_changed', { fee: error.reason });
            }
            if (error instanceof EvmGaslessError && error.kind === 'rejected' && error.reason) {
                return error.reason;
            }
            const failure = chainKitFailureOf(error);
            if (failure?.kind === 'insufficientFunds') {
                return t('send_screen_steps_amount_insufficient_balance');
            }
            if (failure?.kind === 'rejected' && failure.message) {
                return failure.message;
            }
            return t('send_failed');
        },
        [t]
    );
};
