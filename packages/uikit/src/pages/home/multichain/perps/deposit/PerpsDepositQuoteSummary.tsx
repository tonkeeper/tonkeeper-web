import { FC } from 'react';

import { useTranslation } from '../../../../../hooks/translation';
import IcExclamationmarkCircle16 from '../../../../../icons/components/IcExclamationmarkCircle16';
import { Loader } from '../../../../../primitives';
import { MultichainDetailCell } from '../../MultichainDetailCell';

/** What the amount screen knows about the quote for the typed amount; amounts come formatted. */
export type PerpsDepositQuoteView =
    | { kind: 'idle' }
    | { kind: 'loading' }
    | { kind: 'unavailable' }
    | { kind: 'ready'; toAccount: string; fees?: string };

/**
 * Under the asset: what reaches the perps account and what the route costs,
 * or one line while the quote loads or when none came back. Nothing shows
 * before an amount is typed.
 */
export const PerpsDepositQuoteSummary: FC<{ quote: PerpsDepositQuoteView }> = ({ quote }) => {
    const { t } = useTranslation();

    if (quote.kind === 'idle') return null;

    if (quote.kind === 'ready') {
        return (
            <div className="pt-4">
                <div className="overflow-hidden rounded-medium bg-backgroundContent">
                    <MultichainDetailCell
                        label={t('perps_deposit_to_account')}
                        value={`≈ ${quote.toAccount}`}
                        last={quote.fees === undefined}
                    />
                    {quote.fees !== undefined && (
                        <MultichainDetailCell
                            label={t('perps_deposit_fees')}
                            value={`≈ ${quote.fees}`}
                            last
                        />
                    )}
                </div>
                {quote.fees !== undefined && (
                    <p className="px-4 pt-3 text-center text-body2 text-textSecondary">
                        {t('perps_deposit_fees_note')}
                    </p>
                )}
            </div>
        );
    }

    return (
        <div className="flex h-12 items-center justify-center text-body2">
            {quote.kind === 'loading' ? (
                <span className="flex items-center gap-1 text-textSecondary">
                    <Loader size="small" />
                    {t('multichain_swap_quote_fetching')}
                </span>
            ) : (
                <span className="flex items-center gap-1 text-accentRed">
                    <IcExclamationmarkCircle16 className="size-4 shrink-0" />
                    {t('multichain_swap_quote_unavailable')}
                </span>
            )}
        </div>
    );
};
