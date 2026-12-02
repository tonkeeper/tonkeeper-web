import { expect, screenshotEachMode, test } from '../../../../../playwright/test';
import { ConnectNetworksScreenHarness } from './ConnectNetworksScreenHarness';

// The screen lives in a sheet on the page background; the secondary button
// shares its fill with the list card and only reads against that page.
const FRAME = 'w-[358px] bg-backgroundPage';

// One row per granted network with the account's address on that chain;
// EVM networks share the single EVM address.
screenshotEachMode(
    'ConnectNetworksScreen',
    () => (
        <div className={FRAME}>
            <ConnectNetworksScreenHarness
                evmAddress="0x9858EfFD232B4033E47d90003D41EC34EcaEda94"
                tronAddress="TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH"
                networks={['eth', 'base', 'arb', 'bsc', 'tron']}
            />
        </div>
    ),
    ['desktop', 'mobile']
);

test('orders a requested network subset consistently', async ({ mount }) => {
    const c = await mount(
        <div className={FRAME}>
            <ConnectNetworksScreenHarness
                evmAddress="0x9858EfFD232B4033E47d90003D41EC34EcaEda94"
                tronAddress="TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH"
                networks={['arb', 'eth', 'tron', 'bsc', 'base']}
            />
        </div>
    );

    expect(await c.getByText(/^(Tron|Ethereum|Base|BSC|Arbitrum)$/).allTextContents()).toEqual([
        'Ethereum',
        'BSC',
        'Tron',
        'Arbitrum',
        'Base'
    ]);
});
