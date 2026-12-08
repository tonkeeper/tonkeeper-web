import type { Page } from 'playwright-core';

import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsSharePositionStory } from './PerpsSharePositionStory';

// Edge cases the screenshot suite targets:
//   - a profit: green result and glow; the icon falls back to the name's letter.
//   - a loss on a short: red result and glow.
//   - a long market name gives way to the tags; a huge result shrinks to fit.

// The card is a canvas: the buttons turn on once it is drawn. The test theme is
// always full-width, so the sheet shows Copy and Download, never the phone's Share.
const drawn = async (_component: unknown, page: Page) => {
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Copy' })).toBeEnabled();
};
const options = { target: 'dialog', interact: drawn } as const;

screenshotEachMode(
    'PerpsSharePosition profit',
    () => <PerpsSharePositionStory />,
    ['desktop', 'mobile'],
    options
);

screenshotEachMode(
    'PerpsSharePosition loss',
    () => <PerpsSharePositionStory roiPercent={-128.97} side="short" />,
    ['mobile'],
    options
);

screenshotEachMode(
    'PerpsSharePosition long name and result',
    () => (
        <PerpsSharePositionStory
            name="A market with a very long name that cannot fit"
            roiPercent={123456789012.34}
        />
    ),
    ['mobile'],
    options
);

test('PerpsSharePosition names the card for a screen reader', async ({ mount, page }) => {
    await mount(<PerpsSharePositionStory />);
    await expect(page.getByRole('img', { name: /Bitcoin 40x Long \+128\.97%/ })).toBeVisible();
});
