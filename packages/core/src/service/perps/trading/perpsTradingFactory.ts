import type { IStorage } from '../../../Storage';
import type { MultichainWalletAuthHeadersSource } from '../../chainkit/multichainApiAuth';
import type { PerpsAccountState } from '../perpsAccount';
import { perpsTradingSession } from '../perpsAccountSession';
import { readPerpsStoredAccountIndex } from '../perpsWalletData';
import { ensurePerpsPlusTier } from '../perpsAccountTier';
import { createPerpsApi } from '../perpsApi';
import { perpsSecurityConfigInForce } from '../perpsSecurityConfig';
import { PerpsStorageClientOrderIndexAllocator } from './perpsClientOrderIndexAllocator';
import { PerpsIntegratorApprovalStore } from './perpsIntegratorApprovals';
import { PerpsPendingJournal } from './perpsPendingJournal';
import type { PerpsPendingTradingAction } from './perpsPendingModels';
import { PerpsPlannerHost } from './perpsPlannerHost';
import { PERPS_ENVIRONMENT } from './perpsPlannerRules';
import { perpsServerClock } from './perpsServerClock';
import { perpsSubmitLane } from './perpsSubmitLane';
import { PERPS_TRADING_CONFIG } from './perpsTradingPlans';
import { PerpsTradingService } from './perpsTradingService';

const allocators = new WeakMap<IStorage, PerpsStorageClientOrderIndexAllocator>();

/** One allocator per storage: it keeps the last index it handed out in memory too. */
const allocatorOf = (storage: IStorage): PerpsStorageClientOrderIndexAllocator => {
    let allocator = allocators.get(storage);
    if (!allocator) {
        allocator = new PerpsStorageClientOrderIndexAllocator(storage);
        allocators.set(storage, allocator);
    }
    return allocator;
};

/**
 * The trading service of one wallet, wired to tk-perps, the app storage and
 * the app's one chain-kit signer. It trades only with the trading key this
 * session derived; the seed is asked for only where Lighter needs the
 * owner's signature too (the integrator approval).
 */
export const createPerpsTradingService = async (args: {
    wallet: MultichainWalletAuthHeadersSource;
    storage: IStorage;
    accountState: () => Promise<PerpsAccountState>;
    tradingKeyHex: () => Promise<string | undefined>;
    mnemonic: () => Promise<string[]>;
    reissueReadOnlyToken: () => Promise<boolean>;
    /**
     * Told when reconciling settles an operation, whether it succeeded, and
     * whether its order traded for less than was reviewed.
     */
    onSettled?: (
        pending: PerpsPendingTradingAction,
        succeeded: boolean,
        partlyFilled?: boolean
    ) => void;
}): Promise<PerpsTradingService> => {
    const { walletId } = args.wallet;
    const api = createPerpsApi(args.wallet);
    const host = await PerpsPlannerHost.load({
        api,
        serverClock: perpsServerClock,
        reissueReadOnlyToken: args.reissueReadOnlyToken,
        securityConfig: () => perpsSecurityConfigInForce(args.storage)
    });
    return new PerpsTradingService({
        walletId,
        api,
        serverClock: perpsServerClock,
        reissueReadOnlyToken: args.reissueReadOnlyToken,
        host,
        allocator: allocatorOf(args.storage),
        config: PERPS_TRADING_CONFIG,
        tradingKeyHex: args.tradingKeyHex,
        journal: new PerpsPendingJournal(args.storage, walletId, PERPS_ENVIRONMENT),
        onSettled: args.onSettled,
        session: async () =>
            perpsTradingSession(
                await args.accountState(),
                await args.tradingKeyHex(),
                await readPerpsStoredAccountIndex(args.storage, walletId)
            ),
        lane: session =>
            perpsSubmitLane({
                walletId,
                accountIndex: session.accountIndex,
                apiKeyIndex: session.apiKeyIndex,
                api
            }),
        accountTier: async session =>
            ensurePerpsPlusTier({
                api,
                accountIndex: session.accountIndex,
                trigger: 'trade',
                tradingKeyHex: await args.tradingKeyHex(),
                reissueReadOnlyToken: args.reissueReadOnlyToken
            }),
        integrator: new PerpsIntegratorApprovalStore({
            walletId,
            storage: args.storage,
            serverClock: perpsServerClock,
            readIntegrator: () => api.integrator.getIntegrator(),
            tradingKeyHex: args.tradingKeyHex,
            mnemonic: args.mnemonic
        })
    });
};
