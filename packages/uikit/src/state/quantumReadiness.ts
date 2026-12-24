import { useCallback, useMemo } from 'react';
import {
    QueryClient,
    useMutation,
    useQueries,
    useQuery,
    useQueryClient
} from '@tanstack/react-query';
import { Address, Cell } from '@ton/core';
import { sha256_sync, sign } from '@ton/crypto';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { IStorage } from '@tonkeeper/core/dist/Storage';
import {
    Account,
    AccountMultichain,
    AccountTonMnemonic
} from '@tonkeeper/core/dist/entries/account';
import { APIConfig } from '@tonkeeper/core/dist/entries/apis';
import { atom } from '@tonkeeper/core/dist/entries/atom';
import { Network } from '@tonkeeper/core/dist/entries/network';
import { TonWalletStandard, WalletVersion } from '@tonkeeper/core/dist/entries/wallet';
import {
    getMigrationWallets,
    hasTonWalletAssets
} from '@tonkeeper/core/dist/service/migration/migrationApi';
import { CellSigner } from '@tonkeeper/core/dist/entries/signer';
import {
    mnemonicToKeypair,
    resolveMnemonicType
} from '@tonkeeper/core/dist/service/mnemonicService';
import {
    deriveReserveKeysBody,
    findReserveKeysRecord,
    mayHaveBeenSent,
    placeholderReserveKeysBody,
    RESERVE_KEYS_AMOUNT,
    RESERVE_KEYS_SENT_WINDOW_MS,
    reserveKeysRecordHash,
    ReserveKeyScheme
} from '@tonkeeper/core/dist/service/quantumReadinessService';
import {
    QuantumReadinessSummary,
    QuantumWalletState,
    summarizeQuantumWallets
} from '@tonkeeper/core/dist/service/quantumReadinessSummary';
import { BatteryMessageSender } from '@tonkeeper/core/dist/service/ton-blockchain/sender/battery-message-sender';
import {
    TonRawTransaction,
    TonRawTransactionService
} from '@tonkeeper/core/dist/service/ton-blockchain/ton-raw-transaction.service';
import {
    estimationSigner,
    zeroFeeEstimation
} from '@tonkeeper/core/dist/service/ton-blockchain/utils';
import { WalletApi } from '@tonkeeper/core/dist/tonApiV2';
import { NotEnoughBatteryBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBatteryBalanceError';
import { delay } from '@tonkeeper/core/dist/utils/common';
import {
    BATTERY_PENDING_MESSAGES_ERROR_KEY,
    HttpBodyError,
    readHttpErrorBody
} from '@tonkeeper/core/dist/utils/httpError';

import { useAppContext } from '../hooks/appContext';
import { useAppSdk } from '../hooks/appSdk';
import { useAtomValue } from '../libs/useAtom';
import { QueryKey } from '../libs/queryKey';
import {
    batteryApiForAccount,
    batteryAuthTokenStorageKey,
    requireBatteryServiceConfig,
    useBatteryServiceConfig,
    useBatteryUnitTonRate,
    useCanSpendBattery,
    useRequestBatteryAuthToken
} from './battery';
import { useAccountsOrdered } from './folders';
import { getAccountsSecrets } from './mnemonic';
import { useActiveApi, useActiveConfig, useActiveTonNetwork } from './wallet';

const RECHECK_INTERVAL_MS = 5_000;
const UNKNOWN_RETRY_MS = 30_000;
/** A sent record lands among the newest transactions. */
const STATUS_SEARCH_PAGES = 1;
/** A record published earlier, from this app or another one, may be further back. */
const UNLOCK_SEARCH_PAGES = 5;

/** Requests about separate wallets that may run at the same time. */
const PARALLEL_CHECKS = 4;
/** Battery refuses a message while an earlier one of the same wallet is on its way. */
const BUSY_RETRIES = 3;
const BUSY_RETRY_DELAY_MS = 3_000;

/** Why a backup did not go out. `battery`: Battery refused to send it or to pay the fee. */
export type ReserveKeysFailure = 'failed' | 'battery';

export class ReserveKeysSendError extends Error {
    constructor(readonly reason: ReserveKeysFailure, cause?: unknown) {
        super(cause instanceof Error ? cause.message : `Reserve keys backup ${reason}`);
        this.name = 'ReserveKeysSendError';
    }
}

/** Everything is keyed by the raw address of the TON wallet: each TON wallet publishes on its own. */
interface QuantumReadinessState {
    /** Hash of the record each wallet's phrase makes, saved when the phrase is unlocked. */
    recordHashes?: Record<string, string>;
    /** Wallets whose own record was found on chain, with its hash. A record on chain stays there. */
    verifiedRecords?: Record<string, string>;
    bannerClosed?: boolean;
    /** Time each wallet's record may have left, in ms. While fresh, the wallet is not offered again. */
    sentAtByWallet?: Record<string, number>;
}

/**
 * Accounts whose recovery phrase the app holds: TON mnemonic and
 * multichain. Watch-only, hardware, Signer, MAM, multisig and key-only
 * accounts have no phrase to derive reserve keys from.
 */
type QuantumReadinessAccount = AccountTonMnemonic | AccountMultichain;

export interface QuantumWallet {
    account: QuantumReadinessAccount;
    /** The TON wallet that publishes. Battery pays for the record only from a W5 wallet. */
    tonWallet: TonWalletStandard;
    state: QuantumWalletState;
}

type QuantumCandidate = Omit<QuantumWallet, 'state'>;

const quantumCandidate = (account: Account): QuantumCandidate[] => {
    if (account.type !== 'mnemonic' && account.type !== 'multichain') return [];
    const tonWallet = account.allTonWallets.find(w => w.version === WalletVersion.V5R1);
    return tonWallet ? [{ account, tonWallet }] : [];
};

/** Raw addresses whose backup this app is working on, the ones waiting for their turn included. */
const publishing = atom<string[]>([]);

const inBatches = async <T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> => {
    const results: R[] = [];
    for (let i = 0; i < items.length; i += PARALLEL_CHECKS) {
        results.push(...(await Promise.all(items.slice(i, i + PARALLEL_CHECKS).map(run))));
    }
    return results;
};

const readState = async (storage: IStorage): Promise<QuantumReadinessState> =>
    (await storage.get<QuantumReadinessState>(AppKey.QUANTUM_READINESS_STATE)) ?? {};

/** Several wallets are written at once: each change waits for the one before, so none is lost. */
let lastWrite: Promise<unknown> = Promise.resolve();

const updateState = (
    storage: IStorage,
    change: (state: QuantumReadinessState) => QuantumReadinessState
): Promise<void> => {
    const write = lastWrite.then(async () => {
        await storage.set<QuantumReadinessState>(
            AppKey.QUANTUM_READINESS_STATE,
            change(await readState(storage))
        );
    });
    lastWrite = write.catch(() => undefined);
    return write;
};

const withoutKey = <T>(record: Record<string, T> | undefined, key: string) =>
    Object.fromEntries(Object.entries(record ?? {}).filter(([k]) => k !== key));

const rememberRecordHash = (storage: IStorage, address: string, recordHash: string) =>
    updateState(storage, state => ({
        ...state,
        recordHashes: { ...state.recordHashes, [address]: recordHash }
    }));

const rememberVerified = (storage: IStorage, address: string, recordHash: string) =>
    updateState(storage, state => ({
        ...state,
        verifiedRecords: { ...state.verifiedRecords, [address]: recordHash },
        sentAtByWallet: withoutKey(state.sentAtByWallet, address)
    }));

const markSent = (storage: IStorage, address: string) =>
    updateState(storage, state => ({
        ...state,
        sentAtByWallet: { ...state.sentAtByWallet, [address]: Date.now() }
    }));

/** Drops the wallet's sent mark; only the one made at `sentAt` when given, so a newer mark stays. */
const forgetSent = (storage: IStorage, address: string, sentAt?: number) =>
    updateState(storage, state =>
        sentAt === undefined || state.sentAtByWallet?.[address] === sentAt
            ? { ...state, sentAtByWallet: withoutKey(state.sentAtByWallet, address) }
            : state
    );

const useQuantumReadinessState = () => {
    const sdk = useAppSdk();
    return useQuery([QueryKey.quantumReadinessState], () => readState(sdk.storage));
};

const useIsQuantumReadinessEnabled = (): boolean => {
    const { mainnetConfig } = useAppContext();
    const network = useActiveTonNetwork();
    return mainnetConfig.flags.pq_ton_enabled === true && network === Network.MAINNET;
};

/**
 * The wallets the backup is for, in the order of the wallets list, or
 * `undefined` until it is known which they are: mainnet accounts with a
 * phrase and a W5 wallet that holds something and signs by key. Battery does
 * not pay for the record from an empty wallet, where empty means the same as
 * for migration, and an active 2FA turns the key off.
 */
const useQuantumCandidates = (): QuantumCandidate[] | undefined => {
    const accounts = useAccountsOrdered();
    const enabled = useIsQuantumReadinessEnabled();
    const canSpendBattery = useCanSpendBattery();
    const api = useActiveApi();
    const offered = enabled && canSpendBattery === true;

    const candidates = useMemo(() => accounts.flatMap(quantumCandidate), [accounts]);
    const addresses = candidates.map(({ tonWallet }) => tonWallet.rawAddress).sort();

    const { data: holding } = useQuery(
        [QueryKey.quantumReadiness, 'assets', addresses],
        async () => {
            const values = await getMigrationWallets({ api, addresses });
            return values
                .filter(hasTonWalletAssets)
                .map(value => Address.parse(value.account).toRawString());
        },
        {
            enabled: offered && addresses.length > 0,
            staleTime: 60_000,
            keepPreviousData: true
        }
    );

    const { data: signatureDisabled } = useQuery(
        [QueryKey.quantumReadiness, 'signature-disabled', holding],
        async () => {
            const wallets = new WalletApi(api.tonApiV2);
            const disabled = await inBatches(holding!, accountId =>
                wallets.getWalletInfo({ accountId }).then(
                    info => (info.signatureDisabled === true ? [accountId] : []),
                    // Battery tries the message before it is signed and refuses it if the key is off.
                    () => []
                )
            );
            return disabled.flat();
        },
        { enabled: offered && holding !== undefined, staleTime: 60_000, keepPreviousData: true }
    );

    return useMemo(() => {
        if (!offered || !holding || !signatureDisabled) return undefined;
        return candidates.filter(
            ({ tonWallet: { rawAddress } }) =>
                holding.includes(rawAddress) && !signatureDisabled.includes(rawAddress)
        );
    }, [offered, holding, signatureDisabled, candidates]);
};

/** Looks for a wallet's own record and settles its sent mark once it is found or runs out. */
const checkRecord = async (
    { api, storage, client }: { api: APIConfig; storage: IStorage; client: QueryClient },
    address: string,
    recordHash: string
): Promise<boolean> => {
    // Read before the search: a mark that runs out gets one full look before it is dropped.
    const sentAt = (await readState(storage)).sentAtByWallet?.[address];
    const expired = sentAt !== undefined && Date.now() - sentAt >= RESERVE_KEYS_SENT_WINDOW_MS;
    const found = await findReserveKeysRecord(
        api,
        address,
        recordHash,
        sentAt === undefined ? UNLOCK_SEARCH_PAGES : STATUS_SEARCH_PAGES
    );
    if (found) {
        await rememberVerified(storage, address, recordHash);
    } else if (expired) {
        await forgetSent(storage, address, sentAt);
    }
    if (found || expired) {
        await client.invalidateQueries([QueryKey.quantumReadinessState]);
    }
    return found;
};

/**
 * Every wallet the backup is for, with where it stands; `undefined` until
 * the wallets are known or while the feature is off.
 *
 * Ready only when the wallet's own record, matched by the hash of its body,
 * is found among the wallet's transactions; it stays once found. The hash
 * comes from the phrase: it is saved when the wallet is imported and when a
 * backup unlocks it. A wallet without it is not ready, even if another app
 * published for it: the backup then finds that record after the password
 * and sends nothing. Preparing lasts
 * while the backup is under way or its sent record is fresh: the transactions
 * are asked again every few seconds until the record shows or the mark runs
 * out.
 */
export const useQuantumWallets = (): QuantumWallet[] | undefined => {
    const candidates = useQuantumCandidates();
    const api = useActiveApi();
    const sdk = useAppSdk();
    const client = useQueryClient();
    const { data: state } = useQuantumReadinessState();
    const inProgress = useAtomValue(publishing);

    const checks = useQueries({
        queries: (candidates ?? []).map(({ tonWallet: { rawAddress } }) => {
            const recordHash = state?.recordHashes?.[rawAddress];
            const isSent = state?.sentAtByWallet?.[rawAddress] !== undefined;
            return {
                queryKey: [QueryKey.quantumReadiness, rawAddress, recordHash],
                queryFn: () =>
                    checkRecord({ api, storage: sdk.storage, client }, rawAddress, recordHash!),
                enabled: !!recordHash && state?.verifiedRecords?.[rawAddress] === undefined,
                staleTime: isSent ? 0 : 60_000,
                refetchInterval: (_: boolean | undefined, query: { state: { status: string } }) =>
                    query.state.status === 'error'
                        ? UNKNOWN_RETRY_MS
                        : isSent
                        ? RECHECK_INTERVAL_MS
                        : (false as const)
            };
        })
    });

    if (!candidates || !state) return undefined;

    const stateOf = (address: string, isFound: boolean | undefined): QuantumWalletState => {
        if (state.verifiedRecords?.[address] !== undefined || isFound) return 'ready';
        if (inProgress.includes(address)) return 'preparing';
        const sentAt = state.sentAtByWallet?.[address];
        if (sentAt !== undefined) {
            return Date.now() - sentAt < RESERVE_KEYS_SENT_WINDOW_MS ? 'preparing' : 'unknown';
        }
        if (state.recordHashes?.[address] === undefined) return 'not-ready';
        return isFound === undefined ? 'unknown' : 'not-ready';
    };

    return candidates.map((candidate, index) => ({
        ...candidate,
        state: stateOf(candidate.tonWallet.rawAddress, checks[index]?.data)
    }));
};

/** Where all the wallets stand together, for the settings row; `undefined` hides it. */
export const useQuantumReadinessSummary = (): QuantumReadinessSummary | undefined =>
    summarizeQuantumWallets((useQuantumWallets() ?? []).map(wallet => wallet.state));

/** The home banner shows while any wallet is not ready, until the user closes it. */
export const useIsQuantumBannerVisible = (): boolean => {
    const summary = useQuantumReadinessSummary();
    const { data: state } = useQuantumReadinessState();
    return (
        (summary?.status === 'not-ready' || summary?.status === 'partly') &&
        state !== undefined &&
        state.bannerClosed !== true
    );
};

export const useCloseQuantumBanner = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();

    return useMutation(async () => {
        await updateState(sdk.storage, state => ({ ...state, bannerClosed: true }));
        await client.invalidateQueries([QueryKey.quantumReadinessState]);
    });
};

/** A refusal answered over HTTP, as opposed to a network failure. */
const isBatteryRefusal = (e: unknown) =>
    e instanceof NotEnoughBatteryBalanceError ||
    e instanceof HttpBodyError ||
    readHttpErrorBody(e) !== undefined;

/**
 * Whether a failed send left nothing on the network. Battery's own answer
 * comes as `HttpBodyError`; an HTTP error of any other call failed before
 * the message was posted. A network error cannot say.
 */
const provenNotSent = (e: unknown) => {
    if (e instanceof NotEnoughBatteryBalanceError) return true;
    if (e instanceof HttpBodyError) return !mayHaveBeenSent(e.status);
    return readHttpErrorBody(e) !== undefined;
};

/**
 * The scheme that made the wallet key, never a guess from the words: a phrase
 * can be valid in both dictionaries.
 */
const schemeOf = (
    account: QuantumReadinessAccount,
    mnemonic: string[]
): Promise<ReserveKeyScheme> =>
    resolveMnemonicType(mnemonic, account.type === 'multichain' ? 'bip39' : account.mnemonicType);

/**
 * Saves the hash of an imported wallet's record while its phrase is at hand:
 * a wallet backed up before then shows as ready with no password.
 */
export const useRememberReserveKeysRecord = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    const enabled = useIsQuantumReadinessEnabled();

    return useCallback(
        async (imported: Account, mnemonic: string[]) => {
            const [candidate] = quantumCandidate(imported);
            if (!enabled || !candidate) return;
            const address = candidate.tonWallet.rawAddress;
            try {
                const scheme = await schemeOf(candidate.account, mnemonic);
                // The derivation holds the main thread, so the screen is painted first.
                await delay(0);
                const body = await deriveReserveKeysBody(
                    mnemonic,
                    scheme,
                    Address.parse(address),
                    Network.MAINNET
                );
                await rememberRecordHash(sdk.storage, address, reserveKeysRecordHash(body));
                await client.invalidateQueries([QueryKey.quantumReadinessState]);
            } catch (e) {
                // The import stands without it: the backup finds the record after the password.
                console.error(e);
            }
        },
        [sdk, client, enabled]
    );
};

const failureOf = (e: unknown): ReserveKeysFailure =>
    e instanceof ReserveKeysSendError ? e.reason : 'failed';

/** Battery's refusal says the most, so it is the one shown for several wallets. */
const worstFailure = (failures: ReserveKeysFailure[]): ReserveKeysFailure =>
    failures.includes('battery') ? 'battery' : 'failed';

/**
 * Publishes the TEP-911 record of each wallet: a 0.001 TON message from the
 * wallet to itself, which Battery sends and pays for.
 *
 * Before the password, for each wallet: no fresh record of it may be on its
 * way, a record already found on chain ends here, and Battery must accept a
 * record of the same size with every emulated action succeeding, the
 * 0.001 TON included. A wallet that fails does not stop the others. One
 * password prompt unlocks the phrases of the rest. Then, wallet by wallet,
 * the record derived from the phrase is looked for among the wallet's
 * transactions, and only when it is not there do the same keys sign the
 * Battery login, when the wallet has none yet, and the message.
 *
 * The sent mark is written before the request: from there the record may
 * land whatever happens to the reply, so the wallet waits for the index
 * instead of being offered again. Only a refusal that proves nothing left
 * drops the mark.
 *
 * Resolves with why, when some wallets did not go out; the rest are on their
 * way or ready. Rejects with `ReserveKeysSendError` when none did.
 */
export const useBackUpReserveKeys = () => {
    const sdk = useAppSdk();
    const network = useActiveTonNetwork();
    const api = useActiveApi();
    const { batteryHost } = useActiveConfig();
    const batteryServiceConfig = useBatteryServiceConfig();
    const batteryUnitTonRate = useBatteryUnitTonRate();
    const { mutateAsync: requestAuthToken } = useRequestBatteryAuthToken();
    const client = useQueryClient();

    return useMutation<ReserveKeysFailure | undefined, Error, QuantumCandidate[]>(async targets => {
        if (network !== Network.MAINNET) {
            throw new Error('Quantum readiness is offered on mainnet only');
        }
        const { storage } = sdk;
        const refreshState = () => client.invalidateQueries([QueryKey.quantumReadinessState]);

        const isPublished = async (address: string, recordHash: string) => {
            let isFound: boolean;
            try {
                isFound = await findReserveKeysRecord(
                    api,
                    address,
                    recordHash,
                    UNLOCK_SEARCH_PAGES
                );
            } catch (e) {
                throw new ReserveKeysSendError('failed', e);
            }
            if (isFound) {
                await rememberVerified(storage, address, recordHash);
                await refreshState();
            }
            return isFound;
        };

        const batteryFor = ({ account, tonWallet }: QuantumCandidate) => {
            const batteryApi = batteryApiForAccount(batteryHost, account);
            const service = new TonRawTransactionService(api, tonWallet);
            const { excessAccount, messageTtl } = requireBatteryServiceConfig(batteryServiceConfig);
            const sender = (authToken: string, signer: CellSigner) =>
                new BatteryMessageSender(
                    { excessAddress: excessAccount, messageTtl, authToken, batteryUnitTonRate },
                    { tonApi: api, batteryApi },
                    tonWallet,
                    signer
                );
            const selfMessage = (body: Cell): TonRawTransaction => ({
                to: Address.parse(tonWallet.rawAddress),
                value: RESERVE_KEYS_AMOUNT,
                bounce: false,
                body
            });

            return {
                api: batteryApi,
                ensureSends: async (token: string, body: Cell) => {
                    let actions;
                    try {
                        const estimation = await service.estimate(
                            sender(token, estimationSigner),
                            selfMessage(body)
                        );
                        actions = estimation.event?.actions ?? [];
                    } catch (e) {
                        throw new ReserveKeysSendError(
                            isBatteryRefusal(e) ? 'battery' : 'failed',
                            e
                        );
                    }
                    if (actions.length === 0 || actions.some(action => action.status !== 'ok')) {
                        throw new ReserveKeysSendError('failed');
                    }
                },
                send: (token: string, signer: CellSigner, body: Cell) =>
                    service.send(sender(token, signer), zeroFeeEstimation, selfMessage(body))
            };
        };

        const storedToken = async ({ tonWallet }: QuantumCandidate) =>
            (await storage.get<{ token: string }>(batteryAuthTokenStorageKey(tonWallet.publicKey)))
                ?.token;

        /** Whether the wallet still has to publish, as far as it can be told without its phrase. */
        const needsPublishing = async (target: QuantumCandidate): Promise<boolean> => {
            const address = target.tonWallet.rawAddress;
            const state = await readState(storage);
            if (state.verifiedRecords?.[address] !== undefined) return false;
            const sentAt = state.sentAtByWallet?.[address];
            if (sentAt !== undefined && Date.now() - sentAt < RESERVE_KEYS_SENT_WINDOW_MS) {
                return false;
            }
            const knownHash = state.recordHashes?.[address];
            if (knownHash && (await isPublished(address, knownHash))) return false;

            const token = await storedToken(target);
            if (token) {
                await batteryFor(target).ensureSends(
                    token,
                    placeholderReserveKeysBody(Address.parse(address), network)
                );
            }
            return true;
        };

        const publish = async (target: QuantumCandidate, mnemonic: string[]) => {
            const { account, tonWallet } = target;
            const address = tonWallet.rawAddress;
            const battery = batteryFor(target);
            const scheme = await schemeOf(account, mnemonic);
            const keyPair = await mnemonicToKeypair(mnemonic, scheme);

            // The derivation holds the main thread, so the screen is painted first.
            await delay(0);
            const body = await deriveReserveKeysBody(
                mnemonic,
                scheme,
                Address.parse(address),
                network
            );
            const recordHash = reserveKeysRecordHash(body);
            if (recordHash !== (await readState(storage)).recordHashes?.[address]) {
                await rememberRecordHash(storage, address, recordHash);
                if (await isPublished(address, recordHash)) return;
            }

            let token = await storedToken(target);
            if (!token) {
                try {
                    token = await requestAuthToken({
                        wallet: tonWallet,
                        batteryApi: battery.api,
                        signer: async (data: Buffer) => sign(sha256_sync(data), keyPair.secretKey)
                    });
                } catch (e) {
                    throw new ReserveKeysSendError(isBatteryRefusal(e) ? 'battery' : 'failed', e);
                }
                await battery.ensureSends(token, body);
            }

            const signer: CellSigner = Object.assign(
                async (message: Cell) => sign(message.hash(), keyPair.secretKey),
                { type: 'cell' as const }
            );

            for (let attempt = 0; ; attempt++) {
                await markSent(storage, address);
                await refreshState();
                try {
                    await battery.send(token, signer, body);
                    return;
                } catch (e) {
                    if (!provenNotSent(e)) return;
                    const isBusy =
                        e instanceof HttpBodyError &&
                        e.errorKey === BATTERY_PENDING_MESSAGES_ERROR_KEY;
                    if (!isBusy || attempt >= BUSY_RETRIES) {
                        await forgetSent(storage, address);
                        await refreshState();
                        throw new ReserveKeysSendError(
                            e instanceof HttpBodyError || e instanceof NotEnoughBatteryBalanceError
                                ? 'battery'
                                : 'failed',
                            e
                        );
                    }
                    await delay(BUSY_RETRY_DELAY_MS);
                }
            }
        };

        const failures: ReserveKeysFailure[] = [];
        const checked = await inBatches(targets, async target => {
            try {
                return (await needsPublishing(target)) ? [target] : [];
            } catch (e) {
                console.error(e);
                failures.push(failureOf(e));
                return [];
            }
        });
        const pending = checked.flat();

        if (pending.length > 0) {
            const secrets = await getAccountsSecrets(
                sdk,
                pending.map(({ account }) => account.id)
            );
            const addresses = pending.map(({ tonWallet }) => tonWallet.rawAddress);
            publishing.next([...publishing.value, ...addresses]);
            for (let index = 0; index < pending.length; index++) {
                try {
                    const secret = secrets[index];
                    if (secret.type !== 'mnemonic') {
                        throw new Error('Unexpected secret type');
                    }
                    await publish(pending[index], secret.mnemonic);
                } catch (e) {
                    failures.push(failureOf(e));
                } finally {
                    publishing.next(publishing.value.filter(a => a !== addresses[index]));
                }
            }
            await client.invalidateQueries([QueryKey.batteryBalance]);
        }

        if (failures.length === 0) return undefined;
        if (failures.length === targets.length) {
            throw new ReserveKeysSendError(worstFailure(failures));
        }
        return worstFailure(failures);
    });
};
