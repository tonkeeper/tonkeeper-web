import { TextArea } from './TextArea';
import { expect, test } from '../../playwright/test';

test('Enter submits', async ({ mount }) => {
    let submits = 0;
    const component = await mount(
        <TextArea
            id="t"
            value="UQ"
            label="Label"
            onChange={() => {}}
            onSubmit={() => (submits += 1)}
        />
    );
    await component.locator('textarea').press('Enter');
    expect(submits).toBe(1);
});

test('Enter that confirms IME input does not submit', async ({ mount }) => {
    let submits = 0;
    const component = await mount(
        <TextArea
            id="t"
            value="UQ"
            label="Label"
            onChange={() => {}}
            onSubmit={() => (submits += 1)}
        />
    );
    const textarea = component.locator('textarea');
    await textarea.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
    await textarea.dispatchEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true });
    expect(submits).toBe(0);
});
