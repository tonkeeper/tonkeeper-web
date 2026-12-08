import { expect, test } from '../../../../../playwright/test';
import { PerpsLocationStory } from './PerpsLocationStory';
import { PerpsPage } from './PerpsPage';

// The harness boots without `perps_enabled` or a `feature_access` block,
// which is what a region without Perps gets: every Perps route lands on the
// wallet home.

// With Perps off the page renders nothing, so the location marker is the
// only mounted element and is itself the component root: it is looked up on
// the page, not inside the component.
test('PerpsPage sends every route home while Perps is off', async ({ mount, page }) => {
    await mount(
        <PerpsLocationStory>
            <PerpsPage />
        </PerpsLocationStory>
    );
    await expect(page.getByTestId('location')).toHaveText('/multichain');
    await expect(page.getByText('Explore Perps')).toHaveCount(0);
});
