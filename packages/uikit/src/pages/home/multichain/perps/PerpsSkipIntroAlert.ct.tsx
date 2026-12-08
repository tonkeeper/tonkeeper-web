import { expect, screenshot, test } from '../../../../../playwright/test';
import { PerpsSkipIntroAlert } from './PerpsSkipIntroAlert';

// Edge cases the screenshot suite targets:
//   - the 300px card: title, the message with both terms links, Skip and
//     Continue sharing one row.
//   - no Keeper terms url: its name stays plain text.

const TERMS = {
    lighterUrl: 'https://keeperwallet.com/terms/lighter',
    keeperUrl: 'https://keeperwallet.com/terms'
};

const noop = () => {};

screenshot('PerpsSkipIntroAlert', () => (
    <div className="w-fit bg-backgroundPage p-4">
        <PerpsSkipIntroAlert terms={TERMS} onOpenLink={noop} onSkip={noop} onContinue={noop} />
    </div>
));

screenshot('PerpsSkipIntroAlert without Keeper terms', () => (
    <div className="w-fit bg-backgroundPage p-4">
        <PerpsSkipIntroAlert
            terms={{ ...TERMS, keeperUrl: '' }}
            onOpenLink={noop}
            onSkip={noop}
            onContinue={noop}
        />
    </div>
));

test('PerpsSkipIntroAlert opens the terms and reports the choice', async ({ mount }) => {
    const calls: string[] = [];
    const c = await mount(
        <div className="w-fit bg-backgroundPage p-4">
            <PerpsSkipIntroAlert
                terms={TERMS}
                onOpenLink={url => calls.push(url)}
                onSkip={() => calls.push('skip')}
                onContinue={() => calls.push('continue')}
            />
        </div>
    );
    await c.getByRole('button', { name: 'Lighter’s terms' }).click();
    await c.getByRole('button', { name: 'Keeper Terms of Use' }).click();
    await c.getByRole('button', { name: 'Skip' }).click();
    await c.getByRole('button', { name: 'Continue' }).click();
    expect(calls).toEqual([TERMS.lighterUrl, TERMS.keeperUrl, 'skip', 'continue']);
});
