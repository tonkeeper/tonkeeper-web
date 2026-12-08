import { expect, screenshot, test } from '../../../../../playwright/test';
import { PerpsTermsText } from './PerpsTermsText';

// Edge cases the screenshot suite targets:
//   - links in the middle and at the end of a wrapping sentence.
//   - a link with an empty url renders as plain text.

const TEXT =
    'By continuing, you agree to [Lighter’s terms](https://keeperwallet.com/terms/lighter) and [Keeper Terms of Use]().';

const noop = () => {};

screenshot('PerpsTermsText', () => (
    <div className="w-[300px] bg-backgroundPage p-4">
        <PerpsTermsText className="text-body2 text-textSecondary" text={TEXT} onOpen={noop} />
    </div>
));

test('PerpsTermsText opens a link and keeps an empty one as text', async ({ mount }) => {
    const opened: string[] = [];
    const c = await mount(
        <div className="w-[300px] bg-backgroundPage p-4">
            <PerpsTermsText text={TEXT} onOpen={url => opened.push(url)} />
        </div>
    );
    await expect(c.getByRole('button')).toHaveCount(1);
    await expect(c.getByText('Keeper Terms of Use')).toBeVisible();
    await c.getByRole('button', { name: 'Lighter’s terms' }).click();
    expect(opened).toEqual(['https://keeperwallet.com/terms/lighter']);
});
