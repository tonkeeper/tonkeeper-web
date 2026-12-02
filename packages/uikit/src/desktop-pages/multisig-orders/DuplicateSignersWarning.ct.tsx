import { expect, test } from '../../../playwright/test';
import { DuplicateSignersWarning } from './DuplicateSignersWarning';

const A = '0:' + 'aa'.repeat(32);
const B = '0:' + 'bb'.repeat(32);

test('DuplicateSignersWarning shows when one signer fills two slots', async ({ mount }) => {
    const c = await mount(<DuplicateSignersWarning signers={[A, A, B]} />);

    await expect(c).toContainText('same signer');
});

test('DuplicateSignersWarning renders nothing for unique signers', async ({ mount }) => {
    const c = await mount(<DuplicateSignersWarning signers={[A, B]} />);

    await expect(c).toBeEmpty();
});

test('DuplicateSignersWarning renders nothing before signers load', async ({ mount }) => {
    const c = await mount(<DuplicateSignersWarning signers={undefined} />);

    await expect(c).toBeEmpty();
});
