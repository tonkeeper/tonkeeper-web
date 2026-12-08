import { expect, screenshot, test } from '../../../../../playwright/test';
import { PerpsSortPill } from './PerpsSortPill';

// Edge cases the screenshot suite targets:
//   - inline sits in a title row and opens its menu down at the end edge.
//   - floating is centred, pinned over the list bottom, and opens up.

const noop = () => {};

screenshot('PerpsSortPill inline', () => (
    <div className="flex h-[64px] w-[390px] justify-end bg-backgroundPage p-2">
        <PerpsSortPill value="volume" onChange={noop} placement="inline" />
    </div>
));

screenshot(
    'PerpsSortPill inline open',
    () => (
        <div className="flex h-[220px] w-[390px] items-start justify-end bg-backgroundPage p-2">
            <PerpsSortPill value="openInterest" onChange={noop} placement="inline" />
        </div>
    ),
    'desktop',
    {
        interact: async component => {
            await component.getByRole('button', { name: /Open Interest/ }).click();
            await expect(component.getByText('Price Change')).toBeVisible();
        }
    }
);

screenshot(
    'PerpsSortPill floating open',
    () => (
        <div className="flex h-[260px] w-[390px] flex-col justify-end bg-backgroundPage">
            <PerpsSortPill value="priceChange" onChange={noop} placement="floating" />
        </div>
    ),
    'desktop',
    {
        interact: async component => {
            await component.getByRole('button', { name: /Price Change/ }).click();
            await expect(component.getByText('Volume')).toBeVisible();
        }
    }
);

test('PerpsSortPill reports the picked sort', async ({ mount }) => {
    const picked: string[] = [];
    const c = await mount(
        <div className="flex h-[220px] w-[390px] items-start justify-end bg-backgroundPage p-2">
            <PerpsSortPill value="volume" onChange={s => picked.push(s)} placement="inline" />
        </div>
    );
    await c.getByRole('button', { name: /Volume/ }).click();
    await c.getByText('Open Interest').click();
    expect(picked).toEqual(['openInterest']);
});
