import { FC, useState } from 'react';

import {
    PerpsPortfolioOrder,
    PerpsTriggerOrderSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { Modal } from '../../../../../primitives/Modal';
import { PerpsLimitOrderActionsSheet } from './PerpsLimitOrderActionsSheet';
import { PerpsLimitOrderBlock } from './PerpsLimitOrderBlock';
import { PerpsLimitOrderConfirmView } from './PerpsLimitOrderConfirmView';
import { PerpsLimitOrders } from './PerpsLimitOrders';

const TAKE_PROFIT: PerpsTriggerOrderSummary = {
    orderIndex: 41n,
    clientOrderIndex: 7n,
    kind: 'takeProfit',
    side: 'short',
    triggerPrice: 90000,
    baseAmount: 0,
    expiresAtSeconds: 0
};

const STOP_LOSS: PerpsTriggerOrderSummary = {
    ...TAKE_PROFIT,
    orderIndex: 42n,
    clientOrderIndex: 8n,
    kind: 'stopLoss',
    triggerPrice: 61800
};

const BTC: PerpsPortfolioOrder = {
    marketId: 1,
    symbol: 'BTC',
    marginUsd: 250,
    leverage: 10,
    order: {
        id: 'lighter:1:281476',
        orderIndex: 281476n,
        clientOrderIndex: 6n,
        side: 'long',
        limitPrice: 62400,
        remainingBaseAmount: 0.04,
        filledBaseAmount: 0,
        expiresAtSeconds: 1798934400,
        isBelowMarketMinimum: false,
        autoCloseLegs: [TAKE_PROFIT, STOP_LOSS]
    }
};

const ETH: PerpsPortfolioOrder = {
    marketId: 0,
    symbol: 'ETH',
    marginUsd: 80,
    leverage: 5,
    order: {
        ...BTC.order,
        id: 'lighter:0:9001',
        orderIndex: 9001n,
        side: 'short',
        limitPrice: 3420.5,
        remainingBaseAmount: 0.117,
        filledBaseAmount: 0.05,
        expiresAtSeconds: 0,
        autoCloseLegs: []
    }
};

const LONG_VALUES: PerpsPortfolioOrder = {
    marketId: 2,
    symbol: 'A_VERY_LONG_MARKET_NAME',
    order: { ...BTC.order, limitPrice: 1.83e25, autoCloseLegs: [STOP_LOSS] }
};

const ORDERS: Record<string, PerpsPortfolioOrder[]> = {
    two: [ETH, BTC],
    'long-values': [LONG_VALUES],
    none: []
};

/** `Limit orders` on Perps Home at the mockup's width; the market opened is on the wrapper. */
export const PerpsLimitOrdersStory: FC<{ orders?: keyof typeof ORDERS }> = ({ orders = 'two' }) => {
    const [opened, setOpened] = useState('');
    return (
        <div
            className="w-[390px] bg-backgroundPage px-4"
            data-testid="limit-orders"
            data-opened={opened}
        >
            <PerpsLimitOrders orders={ORDERS[orders]} onOpen={id => setOpened(String(id))} />
        </div>
    );
};

/** `Limit orders` on a market page; the order picked is on the wrapper. */
export const PerpsLimitOrderBlockStory: FC<{ orders?: keyof typeof ORDERS }> = ({
    orders = 'two'
}) => {
    const [picked, setPicked] = useState('');
    return (
        <div className="w-[390px] bg-backgroundPage" data-testid="limit-block" data-picked={picked}>
            <PerpsLimitOrderBlock
                orders={ORDERS[orders]}
                onSelect={item => setPicked(item.order.orderIndex.toString())}
            />
        </div>
    );
};

/** The order's actions; the one taken is on the wrapper. */
export const PerpsLimitOrderActionsStory: FC<{ belowMinimum?: boolean }> = ({
    belowMinimum = false
}) => {
    const [taken, setTaken] = useState('');
    return (
        <div data-testid="limit-actions" data-taken={taken}>
            <PerpsLimitOrderActionsSheet
                isOpen
                onClose={() => setTaken('closed')}
                limitPrice={BTC.order.limitPrice}
                isBelowMarketMinimum={belowMinimum}
                onEdit={() => setTaken('edit')}
                onCancelOrder={() => setTaken('cancel')}
            />
        </div>
    );
};

const CONFIRM_VARIANTS = {
    cancel: { kind: 'cancel', item: BTC },
    'cancel-short': { kind: 'cancel', item: ETH },
    modify: {
        kind: 'modify',
        item: BTC,
        review: { limitPrice: 60800, baseAmount: 0.04 },
        removedLegs: [STOP_LOSS]
    },
    'modify-loading': { kind: 'modify', item: BTC },
    error: {
        kind: 'cancel',
        item: BTC,
        error: 'Order filled before it could be cancelled.'
    }
} as const;

/** A limit order change to confirm; Confirm pressed is on the wrapper. */
export const PerpsLimitOrderConfirmStory: FC<{
    variant?: keyof typeof CONFIRM_VARIANTS;
}> = ({ variant = 'cancel' }) => {
    const [confirmed, setConfirmed] = useState('');
    const props = CONFIRM_VARIANTS[variant];
    return (
        <div data-testid="limit-confirm" data-confirmed={confirmed}>
            <Modal isOpen onClose={() => setConfirmed('closed')} variant="content">
                <PerpsLimitOrderConfirmView
                    symbol={props.item.symbol}
                    sizeDecimals={5}
                    {...props}
                    onConfirm={() => setConfirmed('yes')}
                />
            </Modal>
        </div>
    );
};
