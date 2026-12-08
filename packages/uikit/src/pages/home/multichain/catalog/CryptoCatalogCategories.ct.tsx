import { expect, test } from '../../../../../playwright/test';
import { CryptoCatalogCategoryChips } from './CryptoCatalogCategories';

// Rendering is FilterChips' (its own screenshots cover it); these check the
// category list this wrapper feeds it.

const WRAP = 'w-[390px] overflow-hidden bg-backgroundPage px-4 py-3';
const noop = () => {};

test('CryptoCatalogCategoryChips shows Perpetuals only with Perps', async ({ mount }) => {
    const c = await mount(
        <div className={WRAP}>
            <CryptoCatalogCategoryChips value="all" onChange={noop} perpsEnabled={false} />
        </div>
    );
    await expect(c.getByRole('button')).toHaveCount(5);
    await expect(c.getByRole('button', { name: 'Perpetuals' })).toHaveCount(0);
});

test('CryptoCatalogCategoryChips reports the picked category', async ({ mount }) => {
    const picked: string[] = [];
    const c = await mount(
        <div className={WRAP}>
            <CryptoCatalogCategoryChips
                value="all"
                onChange={value => picked.push(value)}
                perpsEnabled
            />
        </div>
    );
    await c.getByRole('button', { name: 'Perpetuals' }).click();
    await c.getByRole('button', { name: 'Commodities' }).click();
    expect(picked).toEqual(['perpetuals', 'commodities']);
});
