import { expect, screenshot, test } from '../../../../../../playwright/test';
import { PerpsLimitOrdersStory } from './PerpsLimitOrderStory';

// Edge cases the screenshot suite targets:
//   - a long with TP and SL under its ticker and a short without auto close.
//   - an order without margin or leverage, with a 26-digit price and a long ticker.
//   - no orders: nothing is rendered.

screenshot('PerpsLimitOrders two', () => <PerpsLimitOrdersStory />, 'mobile');

screenshot(
    'PerpsLimitOrders long values',
    () => <PerpsLimitOrdersStory orders="long-values" />,
    'mobile'
);

test('PerpsLimitOrders shows the limit price and auto close, and opens a market', async ({
    mount
}) => {
    const component = await mount(<PerpsLimitOrdersStory />);
    await expect(component.getByText('Limit orders')).toBeVisible();
    await expect(component.getByText(/^\$\s?250/)).toBeVisible();
    await expect(component.getByText(/^Limit \$\s?62,400\.00$/)).toBeVisible();
    await expect(
        component.getByText(/^TP\s\$\s?90,000\.00\s·\sSL\s\$\s?61,800\.00$/)
    ).toBeVisible();

    await component.getByText('ETH').click();
    await expect(component).toHaveAttribute('data-opened', '0');
});

test('PerpsLimitOrders renders nothing without an order', async ({ mount }) => {
    const component = await mount(<PerpsLimitOrdersStory orders="none" />);
    await expect(component.getByText('Limit orders')).toHaveCount(0);
});
