import { expect, screenshot, test } from '../../../../../../playwright/test';
import { PerpsLimitOrderBlockStory } from './PerpsLimitOrderStory';

// Edge cases the screenshot suite targets:
//   - a short without expiry or auto close, then a long that expires with TP and SL.
//   - a 26-digit price with only a stop loss and no leverage.
//   - no orders: nothing is rendered.

screenshot('PerpsLimitOrderBlock two', () => <PerpsLimitOrderBlockStory />, 'mobile');

screenshot(
    'PerpsLimitOrderBlock long values',
    () => <PerpsLimitOrderBlockStory orders="long-values" />,
    'mobile'
);

test('PerpsLimitOrderBlock shows each order with its auto close and picks one', async ({
    mount
}) => {
    const component = await mount(<PerpsLimitOrderBlockStory />);
    await expect(component.getByText(/^Limit price · Expires /)).toBeVisible();
    await expect(component.getByText('Take profit')).toBeVisible();
    await expect(component.getByText('Stop loss')).toBeVisible();

    await component.getByText(/62,400\.00/).click();
    await expect(component).toHaveAttribute('data-picked', '281476');
});

test('PerpsLimitOrderBlock renders nothing without an order', async ({ mount }) => {
    const component = await mount(<PerpsLimitOrderBlockStory orders="none" />);
    await expect(component.getByText('Limit orders')).toHaveCount(0);
});
