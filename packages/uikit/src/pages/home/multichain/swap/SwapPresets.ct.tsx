import { expect, test } from '../../../../../playwright/test';
import { SwapPresets } from './SwapPresets';
import { presetAmount } from './swap-presets-utils';

test('SwapPresets reports each percent and MAX', async ({ mount }) => {
    const picked: Array<number | 'max'> = [];
    const component = await mount(
        <SwapPresets onPercent={percent => picked.push(percent)} onMax={() => picked.push('max')} />
    );

    for (const label of ['25%', '50%', '75%', 'MAX']) {
        await component.getByRole('button', { name: label }).click();
    }
    expect(picked).toEqual([25, 50, 75, 'max']);
});

test('SwapPresets disables every preset together', async ({ mount }) => {
    const component = await mount(<SwapPresets disabled onPercent={() => {}} onMax={() => {}} />);

    for (const label of ['25%', '50%', '75%', 'MAX']) {
        await expect(component.getByRole('button', { name: label })).toBeDisabled();
    }
});

test('presetAmount rounds down to the asset decimals', () => {
    expect(presetAmount('10', 25, 9)).toBe('2.5');
    expect(presetAmount('1', 75, 2)).toBe('0.75');
    expect(presetAmount('0.123456', 50, 3)).toBe('0.061');
    expect(presetAmount('0', 50, 6)).toBe('0');
});
