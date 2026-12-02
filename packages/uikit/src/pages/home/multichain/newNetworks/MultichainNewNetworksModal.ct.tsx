import { expect, screenshotEachMode, test } from '../../../../../playwright/test';
import { MultichainNewNetworksModalStory } from './MultichainNewNetworksModalStory';

// Holds the orbit still and leaves the confetti out, so screenshots are stable.
test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const phase of ['loading', 'added', 'error'] as const) {
    screenshotEachMode(
        `MultichainNewNetworksModal ${phase}`,
        () => <MultichainNewNetworksModalStory phase={phase} />,
        ['desktop', 'mobile'],
        { target: 'dialog' }
    );
}

test('names every added network, joining the last with "and"', async ({ mount, page }) => {
    await mount(<MultichainNewNetworksModalStory phase="added" />);
    await expect(
        page.getByText('Solana, Robinhood, Polygon and Avalanche are now in your wallet.')
    ).toBeVisible();
});

test('uses the singular sentence for one network', async ({ mount, page }) => {
    await mount(<MultichainNewNetworksModalStory phase="added" added={['sol']} />);
    await expect(page.getByText('Solana is now in your wallet.')).toBeVisible();
});

test('offers a retry and the wallet after a failed pass', async ({ mount, page }) => {
    let retried = false;
    await mount(<MultichainNewNetworksModalStory phase="error" onRetry={() => (retried = true)} />);
    await page.getByRole('button', { name: 'Try again' }).click();
    expect(retried).toBe(true);
    await expect(page.getByRole('button', { name: 'Open wallet' })).toBeVisible();
});
