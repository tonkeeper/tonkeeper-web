import { expect, screenshot, test } from '../../../../../playwright/test';
import { PERPS_MARKETS } from '../../../../../playwright/perpsFixtures';
import { mockPerpsImages } from '../../../../../playwright/perpsMocks';
import { SkeletonScope } from '../../../../primitives';
import { PerpsMarketHero } from './PerpsMarketHero';

// Edge cases the screenshot suite targets:
//   - the live price moves the change off the snapshot baseline: green with
//     the signed dollar amount at reduced opacity, red when falling.
//   - a sub-cent price keeps its six decimals.
//   - no usable price shows a dash and no change line.
//   - loading masks the price and the change.

const WRAP = 'w-[390px] bg-backgroundPage';
const { btc, pepe } = PERPS_MARKETS;

screenshot(
    'PerpsMarketHero live price rising',
    () => (
        <div className={WRAP}>
            <PerpsMarketHero
                image={btc.image}
                snapshotPrice={btc.price}
                snapshotChangePercent={btc.change24hPercent}
                markPrice="98206.85"
            />
        </div>
    ),
    'desktop',
    { setupPage: mockPerpsImages }
);

screenshot(
    'PerpsMarketHero tiny price falling',
    () => (
        <div className={WRAP}>
            <PerpsMarketHero
                image={pepe.image}
                snapshotPrice={pepe.price}
                snapshotChangePercent={pepe.change24hPercent}
            />
        </div>
    ),
    'desktop',
    { setupPage: mockPerpsImages }
);

screenshot('PerpsMarketHero no price', () => (
    <div className={WRAP}>
        <PerpsMarketHero snapshotPrice="0" snapshotChangePercent="0" />
    </div>
));

screenshot('PerpsMarketHero loading', () => (
    <SkeletonScope loading>
        <div className={WRAP}>
            <PerpsMarketHero />
        </div>
    </SkeletonScope>
));

test('PerpsMarketHero re-bases the change on the live price', async ({ mount }) => {
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketHero snapshotPrice="100" snapshotChangePercent="0" markPrice="110" />
        </div>
    );
    await expect(c.getByText(/110\.00/)).toBeVisible();
    await expect(c.getByText('+10.00%')).toBeVisible();
    await expect(c.getByText(/^\+\$\s?10$/)).toBeVisible();
});

test('PerpsMarketHero shows a dash without a price', async ({ mount }) => {
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketHero snapshotPrice="0" snapshotChangePercent="1.5" />
        </div>
    );
    await expect(c.getByText('—')).toBeVisible();
    await expect(c.getByText(/%/)).toHaveCount(0);
});
