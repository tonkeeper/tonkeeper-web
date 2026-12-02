import { expect, test } from '../../../playwright/test';
import { LegacySignDataPayload } from './SignDataNotification';

const c = (...codes: number[]) => String.fromCodePoint(...codes);

test('shows a text payload without bidi controls', async ({ mount }) => {
    const component = await mount(
        <div className="w-[358px]">
            <LegacySignDataPayload
                params={{
                    type: 'text',
                    text: `Authorize withdrawal amount: ${c(0x202e)}100${c(0x202c)} TON`
                }}
            />
        </div>
    );
    await expect(
        component.getByText('Authorize withdrawal amount: 100 TON', { exact: true })
    ).toBeVisible();
});
