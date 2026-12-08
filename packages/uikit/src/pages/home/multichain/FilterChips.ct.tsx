import { expect, screenshot, test } from '../../../../playwright/test';
import { SkeletonScope } from '../../../primitives';
import { FilterChips } from './FilterChips';

// Edge cases the screenshot suite targets:
//   - the selected chip takes the content-attention fill, the rest the
//     secondary button fill.
//   - a row wider than its box scrolls instead of wrapping.
//   - inside a loading skeleton the chips keep their shape without labels.

const WRAP = 'w-[390px] overflow-hidden bg-backgroundPage px-4 py-3';
const OPTIONS = ['All', 'Tokens', 'Commodities', 'Stocks', 'ETFs', 'Perpetuals'].map(label => ({
    value: label.toLowerCase(),
    label
}));
const noop = () => {};

screenshot('FilterChips first selected', () => (
    <div className={WRAP}>
        <FilterChips value="all" options={OPTIONS} onChange={noop} />
    </div>
));

screenshot('FilterChips middle selected', () => (
    <div className={WRAP}>
        <FilterChips value="stocks" options={OPTIONS} onChange={noop} />
    </div>
));

screenshot('FilterChips loading', () => (
    <SkeletonScope loading>
        <div className={WRAP}>
            <FilterChips value="all" options={OPTIONS} onChange={noop} />
        </div>
    </SkeletonScope>
));

test('FilterChips reports the picked chip', async ({ mount }) => {
    const picked: string[] = [];
    const c = await mount(
        <div className={WRAP}>
            <FilterChips value="all" options={OPTIONS} onChange={v => picked.push(v)} />
        </div>
    );
    await c.getByRole('button', { name: 'Commodities' }).click();
    expect(picked).toEqual(['commodities']);
    await expect(c.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
});

test('FilterChips are disabled while loading', async ({ mount }) => {
    const c = await mount(
        <SkeletonScope loading>
            <div className={WRAP}>
                <FilterChips value="all" options={OPTIONS} onChange={noop} />
            </div>
        </SkeletonScope>
    );
    await expect(c.getByRole('button', { name: 'Tokens' })).toBeDisabled();
});
