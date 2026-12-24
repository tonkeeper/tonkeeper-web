/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';

import { PerpsTradingService } from '../perpsTradingService';
import type { PerpsTradingServiceDeps } from '../perpsTradingService';

const session = { accountIndex: 1n, apiKeyIndex: 3 };
const seed = ['one', 'two'];

const setup = (args: { approval?: unknown; active?: boolean }) => {
    const lane = { run: vi.fn((task: () => Promise<unknown>) => task()) };
    const integrator = {
        prepare: vi.fn(async () => args.approval),
        submit: vi.fn(async () => undefined),
        forget: vi.fn()
    };
    const accountTier = vi.fn(async () => undefined);
    const service = new PerpsTradingService({
        walletId: 'wallet',
        session: async () => (args.active === false ? undefined : session),
        lane: () => lane,
        integrator,
        accountTier
    } as unknown as PerpsTradingServiceDeps);
    return { service, lane, integrator, accountTier };
};

describe('PerpsTradingService.prepareTrading', () => {
    it('settles the tier and sends the approval with the open seed', async () => {
        const approval = { id: 'approval' };
        const { service, lane, integrator, accountTier } = setup({ approval });

        await service.prepareTrading(seed);

        expect(accountTier).toHaveBeenCalledWith(session);
        expect(integrator.prepare).toHaveBeenCalledWith(session, false, seed);
        expect(integrator.submit).toHaveBeenCalledWith(approval, session, lane);
    });

    it('sends nothing when the recorded approval holds', async () => {
        const { service, integrator } = setup({});

        await service.prepareTrading(seed);

        expect(integrator.submit).not.toHaveBeenCalled();
    });

    it('does nothing for a wallet with no account to trade with', async () => {
        const { service, integrator, accountTier } = setup({ active: false });

        await service.prepareTrading(seed);

        expect(accountTier).not.toHaveBeenCalled();
        expect(integrator.prepare).not.toHaveBeenCalled();
    });
});
