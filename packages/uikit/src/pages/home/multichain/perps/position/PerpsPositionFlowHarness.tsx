import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { perpsTradingServices } from '../../../../../state/perps/perpsWalletCaches';
import { useActiveAccount } from '../../../../../state/wallet';
import { perpsPositionFakeService } from './perpsPositionFakeService';
import { PERPS_FLOW_POSITION } from './perpsPositionFixture';
import { PerpsMarginFlow } from './PerpsMarginFlow';
import { PerpsPositionFlow } from './PerpsPositionFlow';

const DETAILS = {
    market: { symbol: 'BTC', baseAsset: 'BTC', sizeDecimals: 5 },
    ticker: 'BTC/USD',
    name: 'Bitcoin',
    image: ''
} as unknown as PerpsMarketDetails;

/**
 * The position flow over a fixed long BTC position. With `priced`, the active
 * wallet trades through a fake service that answers every review at once;
 * without it, the reviews never come back and the screens stay loading.
 */
export const PerpsPositionFlowHarness: FC<{
    action: 'edit' | 'cashOut' | 'margin';
    position?: PerpsPositionSummary;
    priced?: boolean;
}> = ({ action, position = PERPS_FLOW_POSITION, priced = false }) => {
    const account = useActiveAccount();
    const [closed, setClosed] = useState(false);
    // Seeded during the first render, before any child asks for the service.
    useState(() => {
        const walletId = multichainApiWalletCredentials(account)?.walletId;
        if (priced && walletId) {
            perpsTradingServices.set(walletId, Promise.resolve(perpsPositionFakeService(position)));
        }
    });
    return (
        <div data-testid="position-flow" data-closed={closed}>
            {action === 'margin' ? (
                <PerpsMarginFlow
                    isOpen
                    onClose={() => setClosed(true)}
                    position={position}
                    details={DETAILS}
                    price={new BigNumber('66141.7')}
                />
            ) : (
                <PerpsPositionFlow
                    isOpen
                    onClose={() => setClosed(true)}
                    action={action}
                    position={position}
                    details={DETAILS}
                    price={new BigNumber('66141.7')}
                />
            )}
        </div>
    );
};
