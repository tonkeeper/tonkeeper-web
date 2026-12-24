import { AppKey } from '../../Keys';
import type { IStorage } from '../../Storage';
import { perpsExclusive } from './trading/perpsExclusive';
import { PERPS_ENVIRONMENT } from './trading/perpsPlannerRules';

const accountIndexKey = (walletId: string) =>
    `${AppKey.PERPS_ACCOUNT_INDEX}_${walletId}_${PERPS_ENVIRONMENT}`;

const unreadableIndexKey = (walletId: string) => `${AppKey.PERPS_UNREADABLE_INDEX}_${walletId}`;

const ownerAddressKey = (walletId: string) => `${AppKey.PERPS_OWNER_ADDRESS}_${walletId}`;

export const perpsIntegratorApprovalKey = (walletId: string) =>
    `${AppKey.PERPS_INTEGRATOR_APPROVAL}_${walletId}`;

export const perpsEventNoticesKey = (walletId: string) =>
    `${AppKey.PERPS_EVENT_NOTICES}_${walletId}`;

const depositFeeMethodKey = (walletId: string) => `${AppKey.PERPS_DEPOSIT_FEE_METHOD}_${walletId}`;

const openLeveragePrefix = (walletId: string) => `${walletId}.`;

/** The entry of `AppKey.PERPS_OPEN_LEVERAGE`, one map shared by every wallet. */
export const perpsOpenLeverageEntry = (walletId: string, marketId: number) =>
    `${openLeveragePrefix(walletId)}${marketId}`;

const journalKeys = (walletId: string): string[] =>
    [AppKey.PERPS_PENDING_JOURNAL, AppKey.PERPS_FUNDING_JOURNAL, AppKey.PERPS_WITHDRAW_JOURNAL].map(
        key => `${key}_${walletId}_${PERPS_ENVIRONMENT}`
    );

/**
 * The Lighter account number saved after the owner check, or `undefined` for
 * a wallet that has not passed one on this device.
 */
export const readPerpsStoredAccountIndex = async (
    storage: IStorage,
    walletId: string
): Promise<number | undefined> => {
    const stored = await storage.get<unknown>(accountIndexKey(walletId));
    return typeof stored === 'number' && Number.isSafeInteger(stored) && stored >= 0
        ? stored
        : undefined;
};

export const savePerpsStoredAccountIndex = async (
    storage: IStorage,
    walletId: string,
    accountIndex: number
): Promise<void> => {
    await storage.set(accountIndexKey(walletId), accountIndex);
};

/**
 * The wallet's Ethereum address as the seed derived it when the seed was open
 * for a deposit. A wallet with no saved account number checks the backend's
 * account against it without asking for the password again.
 */
export const readPerpsOwnerAddress = async (
    storage: IStorage,
    walletId: string
): Promise<string | undefined> => {
    const stored = await storage.get<unknown>(ownerAddressKey(walletId));
    return typeof stored === 'string' && stored !== '' ? stored : undefined;
};

export const savePerpsOwnerAddress = async (
    storage: IStorage,
    walletId: string,
    address: string
): Promise<void> => {
    await storage.set(ownerAddressKey(walletId), address);
};

/** The fee method the wallet last picked for a deposit, as the picker keys it. */
export const readPerpsDepositFeeMethod = async (
    storage: IStorage,
    walletId: string
): Promise<string | undefined> => {
    const stored = await storage.get<unknown>(depositFeeMethodKey(walletId));
    return typeof stored === 'string' && stored !== '' ? stored : undefined;
};

export const savePerpsDepositFeeMethod = async (
    storage: IStorage,
    walletId: string,
    method: string
): Promise<void> => {
    await storage.set(depositFeeMethodKey(walletId), method);
};

/**
 * Keeps a journal that cannot be read as evidence under a second key, and
 * lists that key so deleting the wallet can find it: storage cannot be
 * enumerated by prefix.
 */
export const keepUnreadablePerpsJournal = async (
    storage: IStorage,
    walletId: string,
    journalKey: string,
    stored: unknown
): Promise<void> => {
    const copyKey = `${journalKey}_unreadable_${Date.now()}`;
    await storage.set(copyKey, stored);
    await perpsExclusive(unreadableIndexKey(walletId), async () => {
        const listed = (await storage.get<string[]>(unreadableIndexKey(walletId))) ?? [];
        await storage.set(unreadableIndexKey(walletId), [...listed, copyKey]);
    });
};

/**
 * Removes what the wallet's perps left in storage: journals, their unreadable
 * copies, the account number, owner address, integrator approval, notices,
 * the deposit fee method and the leverage last used per market.
 */
export const forgetPerpsWalletData = async (storage: IStorage, walletId: string): Promise<void> => {
    const listed = (await storage.get<string[]>(unreadableIndexKey(walletId))) ?? [];
    const keys = [
        ...journalKeys(walletId),
        ...(Array.isArray(listed) ? listed.filter(key => typeof key === 'string') : []),
        unreadableIndexKey(walletId),
        accountIndexKey(walletId),
        ownerAddressKey(walletId),
        perpsIntegratorApprovalKey(walletId),
        perpsEventNoticesKey(walletId),
        depositFeeMethodKey(walletId)
    ];
    for (const key of keys) await storage.delete(key);

    const leverages = await storage.get<Record<string, number>>(AppKey.PERPS_OPEN_LEVERAGE);
    if (leverages && typeof leverages === 'object') {
        const prefix = openLeveragePrefix(walletId);
        const kept = Object.fromEntries(
            Object.entries(leverages).filter(([entry]) => !entry.startsWith(prefix))
        );
        if (Object.keys(kept).length !== Object.keys(leverages).length) {
            await storage.set(AppKey.PERPS_OPEN_LEVERAGE, kept);
        }
    }
};
