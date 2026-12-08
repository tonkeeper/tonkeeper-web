import { CSSProperties, forwardRef, ReactNode } from 'react';

import { useTranslation } from '../../../../../hooks/translation';
import { cn } from '../../../../../libs/css';
import { PerpsChartOperation } from './usePerpsChartOperations';

const Row = ({ label, value }: { label: ReactNode; value: ReactNode }) => (
    <div className="flex items-center justify-between gap-4 whitespace-nowrap">
        <span className="text-body3 text-textSecondary">{label}</span>
        <span className="text-label3 text-textPrimary">{value}</span>
    </div>
);

/**
 * What the crosshair's bar holds of the account's trades: one operation's
 * price, size, amount and realized PnL, or a line for each of several.
 */
export const PerpsChartOperationTooltip = forwardRef<
    HTMLDivElement,
    { operations: readonly PerpsChartOperation[]; className?: string; style?: CSSProperties }
>(({ operations, className, style }, ref) => {
    const { t } = useTranslation();
    const single = operations.length === 1 ? operations[0] : undefined;
    return (
        <div
            ref={ref}
            style={style}
            className={cn(
                'flex flex-col gap-0.5 rounded-[16px] bg-backgroundContentTint px-3 py-2.5',
                single ? 'min-w-[168px]' : 'min-w-[232px]',
                className
            )}
        >
            <span className="whitespace-nowrap pb-0.5 text-label3 text-textPrimary">
                {single ? single.title : t('perps_chart_operations', { count: operations.length })}
            </span>
            {single ? (
                <>
                    {single.price && <Row label={t('perps_order_price')} value={single.price} />}
                    {single.size && <Row label={t('perps_confirm_size')} value={single.size} />}
                    {single.amount && (
                        <Row label={t('perps_chart_op_amount')} value={single.amount} />
                    )}
                    {single.pnl && (
                        <Row
                            label={t('perps_chart_op_realized_pnl')}
                            value={
                                <span
                                    className={
                                        single.pnl.positive ? 'text-accentGreen' : 'text-accentRed'
                                    }
                                >
                                    {single.pnl.text}
                                </span>
                            }
                        />
                    )}
                </>
            ) : (
                operations.map(operation => (
                    <Row
                        key={operation.id}
                        label={[operation.title, operation.size].filter(Boolean).join(' ')}
                        value={operation.amount}
                    />
                ))
            )}
        </div>
    );
});
PerpsChartOperationTooltip.displayName = 'PerpsChartOperationTooltip';
