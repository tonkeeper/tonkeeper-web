import { expect, screenshot, test } from '../../../../../playwright/test';
import {
    PERPS_BTC_IMAGE,
    perpsBareClose,
    perpsClosedProfit,
    perpsIncreasedShort,
    perpsLiquidatedShort,
    perpsOpened,
    perpsStopLossReduced
} from './perpsHistoryDetailFixture';
import { PerpsPositionEventDetail } from './PerpsPositionEventDetail';

const noop = () => {};
const FRAME = 'w-[390px] bg-backgroundPage py-6';

screenshot('PerpsPositionEventDetail opened', () => (
    <div className={FRAME}>
        <PerpsPositionEventDetail activity={perpsOpened} kind="opened" image={PERPS_BTC_IMAGE} />
    </div>
));

screenshot('PerpsPositionEventDetail increased short', () => (
    <div className={FRAME}>
        <PerpsPositionEventDetail
            activity={perpsIncreasedShort}
            kind="increased"
            image={PERPS_BTC_IMAGE}
        />
    </div>
));

screenshot('PerpsPositionEventDetail closed with profit', () => (
    <div className={FRAME}>
        <PerpsPositionEventDetail
            activity={perpsClosedProfit}
            image={PERPS_BTC_IMAGE}
            kind="closed"
            sizeDecimals={5}
            onShare={noop}
        />
    </div>
));

screenshot('PerpsPositionEventDetail liquidated short', () => (
    <div className={FRAME}>
        <PerpsPositionEventDetail
            activity={perpsLiquidatedShort}
            image={PERPS_BTC_IMAGE}
            kind="liquidated"
            sizeDecimals={5}
            onShare={noop}
        />
    </div>
));

screenshot('PerpsPositionEventDetail stop loss on a reduce', () => (
    <div className={FRAME}>
        <PerpsPositionEventDetail
            activity={perpsStopLossReduced}
            image={PERPS_BTC_IMAGE}
            kind="stop_loss"
            sizeDecimals={5}
            onShare={noop}
        />
    </div>
));

screenshot('PerpsPositionEventDetail without figures', () => (
    <div className={FRAME}>
        <PerpsPositionEventDetail activity={perpsBareClose} kind="closed" />
    </div>
));

test('an open shows its margin, entry and fee only', async ({ mount }) => {
    const c = await mount(<PerpsPositionEventDetail activity={perpsOpened} kind="opened" />);
    await expect(c).toContainText('Long opened on');
    await expect(c).toContainText(/\$\s?20\.50/);
    await expect(c).toContainText('Entry price');
    await expect(c).toContainText('Fee');
    await expect(c).not.toContainText('Size');
    await expect(c).not.toContainText('Close price');
    await expect(c).not.toContainText('Funding');
    await expect(c.getByRole('button', { name: 'Share' })).toHaveCount(0);
});

test('an add shows its size in dollars and in the base token', async ({ mount }) => {
    const c = await mount(
        <PerpsPositionEventDetail activity={perpsIncreasedShort} kind="increased" />
    );
    await expect(c).toContainText('Short increased on');
    await expect(c).toContainText('Size');
    await expect(c).toContainText('BTC');
    await expect(c).not.toContainText('Close price');
});

test('a close shows its result, the side tags, profit and funding', async ({ mount }) => {
    const c = await mount(
        <PerpsPositionEventDetail
            activity={perpsClosedProfit}
            kind="closed"
            sizeDecimals={5}
            onShare={noop}
        />
    );
    await expect(c).toContainText('Long closed on');
    await expect(c).toContainText(/\+\s\$\s?10\.25/);
    await expect(c).toContainText('40x');
    await expect(c).toContainText('Close price');
    await expect(c).toContainText('Profit');
    await expect(c).toContainText('+10.01%');
    await expect(c).toContainText('Funding');
});

test('a loss is named as a loss', async ({ mount }) => {
    const c = await mount(
        <PerpsPositionEventDetail activity={perpsLiquidatedShort} kind="liquidated" />
    );
    await expect(c).toContainText('Short liquidated on');
    await expect(c).toContainText('Loss');
    await expect(c).not.toContainText('Profit');
});

test('a reduce has no funding row', async ({ mount }) => {
    const c = await mount(
        <PerpsPositionEventDetail activity={perpsStopLossReduced} kind="stop_loss" />
    );
    await expect(c).toContainText('Stop Loss executed on');
    await expect(c).not.toContainText('Funding');
});

test('share calls back', async ({ mount }) => {
    let shared = false;
    const c = await mount(
        <PerpsPositionEventDetail
            activity={perpsClosedProfit}
            kind="closed"
            onShare={() => {
                shared = true;
            }}
        />
    );
    await c.getByRole('button', { name: 'Share' }).click();
    expect(shared).toBe(true);
});
