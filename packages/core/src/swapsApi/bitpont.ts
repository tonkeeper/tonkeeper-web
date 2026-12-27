import type { CrossSwapQuoteV3 } from '../swapsApiGenerated/models';

const ethereumUsdc = 'eth/mainnet/erc20/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const baseUsdc = 'base/mainnet/erc20/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const arbitrumUsdc = 'arb/mainnet/erc20/0xaf88d065e77c8cc2239327c5edb3a432268e5831';

// Only fixed mainnet workspaces. Never pass wallet, quote or amount data to an external site.
const workspaces = [
    ['base/mainnet/coin', baseUsdc, 'https://www.bitpont.com/swap/base/eth/usdc/'],
    ['eth/mainnet/coin', ethereumUsdc, 'https://www.bitpont.com/swap/ethereum/eth/usdc/'],
    ['arb/mainnet/coin', arbitrumUsdc, 'https://www.bitpont.com/swap/arbitrum/eth/usdc/'],
    [ethereumUsdc, baseUsdc, 'https://www.bitpont.com/bridge/ethereum/usdc/base/usdc/'],
    [baseUsdc, ethereumUsdc, 'https://www.bitpont.com/bridge/base/usdc/ethereum/usdc/'],
    [arbitrumUsdc, baseUsdc, 'https://www.bitpont.com/bridge/arbitrum/usdc/base/usdc/'],
    [baseUsdc, arbitrumUsdc, 'https://www.bitpont.com/bridge/base/usdc/arbitrum/usdc/'],
    [ethereumUsdc, arbitrumUsdc, 'https://www.bitpont.com/bridge/ethereum/usdc/arbitrum/usdc/'],
    [arbitrumUsdc, ethereumUsdc, 'https://www.bitpont.com/bridge/arbitrum/usdc/ethereum/usdc/']
] as const;

export function bitpontReviewUrl(
    sourceId: string,
    destinationId: string,
    quote: CrossSwapQuoteV3 | undefined
): string | undefined {
    // A provider refusal, including one mixed with no_route, must never offer a way around it.
    if (
        !quote?.providerErrors?.length ||
        quote.routes.length ||
        quote.experimentalRoutes?.length ||
        quote.experimentalErrors?.length ||
        quote.providerErrors.some(error => error.code !== 'no_route')
    ) {
        return undefined;
    }

    return workspaces.find(([from, to]) => from === sourceId && to === destinationId)?.[2];
}
