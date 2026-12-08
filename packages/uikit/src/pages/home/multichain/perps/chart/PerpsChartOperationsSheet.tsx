import { FC } from 'react';

import { useTranslation } from '../../../../../hooks/translation';
import { useDateTimeFormat } from '../../../../../hooks/useDateTimeFormat';
import { cn } from '../../../../../libs/css';
import { Modal } from '../../../../../primitives/Modal';
import { MultichainDetailCell } from '../../MultichainDetailCell';
import { PerpsChartOperation } from './usePerpsChartOperations';

/**
 * The trades behind a tapped chart marker: one operation's size, price and
 * realized PnL, or a list of several with the time of each and its leverage
 * or PnL.
 */
export const PerpsChartOperationsSheet: FC<{
    operations: readonly PerpsChartOperation[];
    onClose: () => void;
}> = ({ operations, onClose }) => {
    const { t } = useTranslation();
    const formatDate = useDateTimeFormat();
    const single = operations.length === 1 ? operations[0] : undefined;

    const rows = single
        ? [
              single.sizeChange && { label: t('perps_confirm_size'), value: single.sizeChange },
              single.price && { label: t('perps_order_price'), value: single.price },
              single.pnl && { label: t('perps_chart_op_realized_pnl'), value: single.pnl.text }
          ].filter((row): row is { label: string; value: string } => Boolean(row))
        : [];

    return (
        <Modal
            isOpen
            onClose={onClose}
            topBarTitle={single?.title ?? t('perps_chart_operations', { count: operations.length })}
        >
            <div className="pb-4">
                <div className="overflow-hidden rounded-medium bg-backgroundContent">
                    {single
                        ? rows.map((row, index) => (
                              <MultichainDetailCell
                                  key={row.label}
                                  label={row.label}
                                  value={row.value}
                                  last={index === rows.length - 1}
                              />
                          ))
                        : operations.map((operation, index) => (
                              <div
                                  key={operation.id}
                                  className={cn(
                                      'flex flex-col p-4',
                                      index < operations.length - 1 &&
                                          'border-b-[0.5px] border-separatorCommon'
                                  )}
                              >
                                  <span className="flex justify-between gap-4 text-label1 text-textPrimary">
                                      <span className="truncate">{operation.title}</span>
                                      <span className="shrink-0">{operation.sizeChange}</span>
                                  </span>
                                  <span className="truncate text-body2 text-textSecondary">
                                      {[
                                          formatDate(operation.timestamp, {
                                              hour: '2-digit',
                                              minute: '2-digit',
                                              second: '2-digit'
                                          }),
                                          operation.pnl
                                              ? `${t('perps_chart_op_pnl')} ${operation.pnl.text}`
                                              : operation.leverage
                                      ]
                                          .filter(Boolean)
                                          .join(' · ')}
                                  </span>
                              </div>
                          ))}
                </div>
            </div>
        </Modal>
    );
};
