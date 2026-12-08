import { PERPS_IMAGE_HOST } from '../../../../../playwright/perpsFixtures';
import { mockPerpsImages } from '../../../../../playwright/perpsMocks';
import { expect, screenshotEachMode, test } from '../../../../../playwright/test';
import { PerpsIntroCarousel } from './PerpsIntroCarousel';

// Edge cases the screenshot suite targets:
//   - Learn Basics: the first page, the progress bar with one segment lit,
//     the close button, full-screen on mobile and a dialog on desktop.
//   - the consent: the last page with its button and the terms caption.
//   - the skip question over the consent, with both terms links.
//   - the loader while the story loads.

const PAGES = [
    {
        title: 'Perpetual Futures',
        description: 'Use perps to trade on an asset’s future price movements.',
        image: `${PERPS_IMAGE_HOST}/1.png`
    },
    {
        title: 'Think the price will rise? Open a long position',
        description: 'As the price increases, so does your potential profit.',
        image: `${PERPS_IMAGE_HOST}/2.png`
    },
    {
        title: 'Please note: Perpetuals carry high risk',
        description:
            'You can lose your entire investment quickly due to leverage and market swings.',
        button: 'Start Trading'
    }
];

const TERMS = {
    lighterUrl: 'https://keeperwallet.com/terms/lighter',
    keeperUrl: 'https://keeperwallet.com/terms'
};

const noop = () => {};

screenshotEachMode(
    'PerpsIntroCarousel basics',
    () => <PerpsIntroCarousel isOpen pages={PAGES.slice(0, 2)} onClose={noop} />,
    ['desktop', 'mobile'],
    { target: 'dialog', setupPage: mockPerpsImages }
);

screenshotEachMode(
    'PerpsIntroCarousel consent last page',
    () => <PerpsIntroCarousel isOpen pages={PAGES} terms={TERMS} onClose={noop} />,
    ['desktop', 'mobile'],
    {
        target: 'dialog',
        interact: async (_, page) => {
            // Arrow keys reach the carousel only once its first page is on screen.
            await expect(page.getByRole('dialog').getByText('Perpetual Futures')).toBeVisible();
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowRight');
            await expect(page.getByRole('button', { name: 'Start Trading' })).toBeVisible();
        }
    }
);

screenshotEachMode(
    'PerpsIntroCarousel skip question',
    () => <PerpsIntroCarousel isOpen pages={PAGES} terms={TERMS} onClose={noop} />,
    ['desktop', 'mobile'],
    {
        target: 'dialog',
        interact: async (_, page) => {
            await page.getByRole('button', { name: 'Close' }).click();
            await expect(page.getByRole('alertdialog')).toBeVisible();
        }
    }
);

screenshotEachMode(
    'PerpsIntroCarousel loading',
    () => <PerpsIntroCarousel isOpen pages={[]} loading onClose={noop} />,
    ['desktop'],
    { target: 'dialog', setupPage: mockPerpsImages }
);

test('PerpsIntroCarousel pages forward and back', async ({ mount, page }) => {
    const views: number[] = [];
    await mount(
        <PerpsIntroCarousel
            isOpen
            pages={PAGES}
            onClose={noop}
            onPageView={index => views.push(index)}
        />
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Perpetual Futures')).toBeVisible();
    await dialog.getByRole('button', { name: 'Next page' }).click();
    await expect(dialog.getByText('Think the price will rise?', { exact: false })).toBeVisible();
    await dialog.getByRole('button', { name: 'Previous page' }).click();
    await expect(dialog.getByText('Perpetual Futures')).toBeVisible();
    expect(views).toEqual([0, 1, 0]);
});

test('PerpsIntroCarousel basics closes at once and shows no consent button', async ({
    mount,
    page
}) => {
    let closed = 0;
    await mount(<PerpsIntroCarousel isOpen pages={PAGES} onClose={() => (closed += 1)} />);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: 'Start Trading' })).toHaveCount(0);
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(closed).toBe(1);
});

test('PerpsIntroCarousel consent accepts on the last page button', async ({ mount, page }) => {
    let accepted = 0;
    await mount(
        <PerpsIntroCarousel
            isOpen
            pages={PAGES}
            terms={TERMS}
            onAccept={() => (accepted += 1)}
            onClose={noop}
        />
    );
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.getByRole('button', { name: 'Start Trading' }).click();
    expect(accepted).toBe(1);
});

test('PerpsIntroCarousel consent asks before closing: Skip leaves, Continue accepts', async ({
    mount,
    page
}) => {
    const calls: string[] = [];
    await mount(
        <PerpsIntroCarousel
            isOpen
            pages={PAGES}
            terms={TERMS}
            onAccept={() => calls.push('accept')}
            onClose={() => calls.push('close')}
        />
    );
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Close' }).click();
    const alert = page.getByRole('alertdialog');
    await expect(alert.getByText('Skip the intro?')).toBeVisible();
    expect(calls).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(alert).toHaveCount(0);

    await page.keyboard.press('Escape');
    await alert.getByRole('button', { name: 'Continue' }).click();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await alert.getByRole('button', { name: 'Skip' }).click();
    expect(calls).toEqual(['accept', 'close']);
});
