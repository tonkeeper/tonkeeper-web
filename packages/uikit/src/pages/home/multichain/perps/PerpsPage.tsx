import { FC } from 'react';
import { Redirect, Route, Switch, useRouteMatch } from 'react-router-dom';

import { perpsSignedSymbols } from '@tonkeeper/core/dist/service/perps/perpsMarkets';

import { useNavigate } from '../../../../hooks/router/useNavigate';
import { MultichainRoute, perpsMarketPath, PerpsRoute } from '../../../../libs/routes';
import { useDevSettings } from '../../../../state/dev';
import { usePerpsSectionOpened } from '../../../../state/perps/perpsEntry';
import { usePerpsSecurityConfig } from '../../../../state/perps/usePerpsDeposit';
import { useIsPerpsEnabled, usePerpsAccessRefresh } from '../../../../state/perps/usePerpsEnabled';
import { useAcceptPerpsStory, usePerpsStoryAccepted } from '../../../../state/perps/usePerpsStory';
import {
    usePerpsHasStoredActivation,
    usePerpsSettleStoredAccount
} from '../../../../state/perps/usePerpsAccount';
import { usePerpsAccountTier } from '../../../../state/perps/usePerpsAccountTier';
import { usePerpsReadOnlyTokenRepair } from '../../../../state/perps/usePerpsReadOnlyToken';
import { usePerpsTradingMaintenance } from '../../../../state/perps/usePerpsTradingMaintenance';
import { PerpsHomeScreen } from './PerpsHomeScreen';
import { PerpsIntro } from './PerpsIntro';
import { PerpsMarketScreen } from './PerpsMarketScreen';
import { PerpsNotificationsOfferHost } from './PerpsNotificationsOffer';
import { PerpsRegionSheetHost } from './PerpsRegionSheet';
import { PerpsTradeStatusToast } from './PerpsTradeStatusToast';
import { PerpsSearchScreen } from './PerpsSearchScreen';

interface PerpsScreenProps {
    compact: boolean;
}

/**
 * A market named by its ticker opens under its id, found among the symbols of
 * the signed config, any case, as on iOS. An unknown ticker opens Perps home.
 */
const PerpsTickerRedirect: FC<{ ticker: string }> = ({ ticker }) => {
    const { security, isReady } = usePerpsSecurityConfig();
    if (!isReady) return null;
    const wanted = ticker.toUpperCase();
    const match = [...(perpsSignedSymbols(security)?.entries() ?? [])].find(
        ([, symbol]) => symbol.toUpperCase() === wanted
    );
    return <Redirect to={match ? perpsMarketPath(match[0]) : MultichainRoute.perps} />;
};

const PerpsMarketRoute: FC<PerpsScreenProps> = ({ compact }) => {
    const { params } = useRouteMatch<{ marketId: string }>();
    if (/^[A-Za-z0-9]+$/.test(params.marketId) && !/^\d+$/.test(params.marketId)) {
        return <PerpsTickerRedirect ticker={params.marketId} />;
    }
    if (!/^\d+$/.test(params.marketId)) {
        return <Redirect to={MultichainRoute.perps} />;
    }
    return <PerpsMarketScreen compact={compact} marketId={Number(params.marketId)} />;
};

/**
 * Token restore, tier upgrade, journal restore and take profit / stop loss
 * renewal touch the user's Lighter account, so they run only once Perps is on,
 * its terms are accepted and the wallet has an activation saved.
 */
const PerpsBackgroundActions: FC = () => {
    usePerpsSettleStoredAccount();
    const hasStoredActivation = usePerpsHasStoredActivation();
    return hasStoredActivation ? <PerpsBackgroundActionsRunner /> : null;
};

const PerpsBackgroundActionsRunner: FC = () => {
    usePerpsReadOnlyTokenRepair();
    usePerpsAccountTier();
    usePerpsTradingMaintenance();
    return null;
};

/**
 * Every Perps screen, behind the feature gate: with Perps off, any of its
 * routes lands on the wallet home. Until the terms are accepted on this
 * device, any route opens the intro instead, whatever led to it.
 */
export const PerpsPage: FC<{ compact?: boolean }> = ({ compact = false }) => {
    const isPerpsEnabled = useIsPerpsEnabled();
    const { isLoading } = useDevSettings();
    const { data: accepted, isLoading: isConsentLoading } = usePerpsStoryAccepted();
    const { mutate: accept } = useAcceptPerpsStory();
    const navigate = useNavigate();
    usePerpsAccessRefresh();
    usePerpsSectionOpened(!isLoading && isPerpsEnabled);

    if (isLoading || isConsentLoading) {
        return null;
    }
    if (!isPerpsEnabled) {
        return <Redirect to={MultichainRoute.home} />;
    }
    if (!accepted) {
        return (
            <PerpsIntro
                mode="consent"
                onAccept={() => accept()}
                onClose={() => navigate(MultichainRoute.home, { replace: true })}
            />
        );
    }

    return (
        <>
            <PerpsBackgroundActions />
            <PerpsTradeStatusToast />
            <Switch>
                <Route path={`${MultichainRoute.perps}${PerpsRoute.market}/:marketId`}>
                    <PerpsMarketRoute compact={compact} />
                </Route>
                <Route path={`${MultichainRoute.perps}${PerpsRoute.search}`}>
                    <PerpsSearchScreen compact={compact} />
                </Route>
                <Route>
                    <PerpsHomeScreen compact={compact} />
                </Route>
            </Switch>
            {/* After the routes, so it opens over a trade sheet that shows again as it opens. */}
            <PerpsRegionSheetHost />
            <PerpsNotificationsOfferHost />
        </>
    );
};
