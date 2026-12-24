import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Address, Cell } from '@ton/core';
import { sha256_sync, sign } from '@ton/crypto';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { IStorage } from '@tonkeeper/core/dist/Storage';
import {
    Account,
    AccountMultichain,
    AccountTonMnemonic
} from '@tonkeeper/core/dist/entries/account';
import { Network } from '@tonkeeper/core/dist/entries/network';
import { WalletVersion } from '@tonkeeper/core/dist/entries/wallet';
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
import { BatteryMessageSender } from '@tonkeeper/core/dist/service/ton-blockchain/sender/battery-message-sender';
import { TonRawTransaction } from '@tonkeeper/core/dist/service/ton-blockchain/ton-raw-transaction.service';
import {
    estimationSigner,
    zeroFeeEstimation
} from '@tonkeeper/core/dist/service/ton-blockchain/utils';
import { NotEnoughBatteryBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBatteryBalanceError';
import { HttpBodyError, readHttpErrorBody } from '@tonkeeper/core/dist/utils/httpError';

import { useAppContext } from '../hooks/appContext';
import { useAppSdk } from '../hooks/appSdk';
import { useTonRawTransactionService } from '../hooks/blockchain/useBlockchainService';
import { QueryKey } from '../libs/queryKey';
import {
    requireBatteryServiceConfig,
    useBatteryApi,
    useBatteryAuthToken,
    useBatteryServiceConfig,
    useBatteryUnitTonRate,
    useCanSeeBattery,
    useRequestBatteryAuthToken
} from './battery';
import { getAccountSecret } from './mnemonic';
import { useActiveAccount, useActiveApi, useActiveTonNetwork } from './wallet';

const RECHECK_INTERVAL_MS = 5_000;
const UNKNOWN_RETRY_MS = 30_000;
/** A sent record lands among the newest transactions. */
const STATUS_SEARCH_PAGES = 1;
/** A record published earlier, from this app or another one, may be further back. */
const UNLOCK_SEARCH_PAGES = 5;

export type QuantumReadinessStatus = 'not-ready' | 'preparing' | 'ready';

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
    bannerClosedWallets?: Record<string, boolean>;
    /** Time each wallet's record may have left, in ms. While fresh, the wallet is not offered again. */
    sentAtByWallet?: Record<string, number>;
}

/**
 * Accounts whose recovery phrase the app holds: TON mnemonic and
 * multichain. Watch-only, hardware, Signer, MAM, multisig and key-only
 * accounts have no phrase to derive reserve keys from.
 */
type QuantumReadinessAccount = AccountTonMnemonic | AccountMultichain;

/** Battery pays for the record only from a W5 wallet. */
const isQuantumReadinessAccount = (account: Account): account is QuantumReadinessAccount =>
    (account.type === 'mnemonic' || account.type === 'multichain') &&
    account.activeTonWallet?.version === WalletVersion.V5R1;

const readState = async (storage: IStorage): Promise<QuantumReadinessState> =>
    (await storage.get<QuantumReadinessState>(AppKey.QUANTUM_READINESS_STATE)) ?? {};

const updateState = async (
    storage: IStorage,
    change: (state: QuantumReadinessState) => QuantumReadinessState
) => {
    await storage.set<QuantumReadinessState>(
        AppKey.QUANTUM_READINESS_STATE,
        change(await readState(storage))
    );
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

/**
 * Whether the active account gets the quantum readiness entries: a
 * mainnet phrase-holding account that Battery serves (2FA turns Battery
 * off), with the remote flag on, and a TON wallet that holds something.
 * Battery does not pay for the record from an empty wallet; empty means
 * the same as for migration.
 */
export const useIsQuantumReadinessOffered = (): boolean => {
    const account = useActiveAccount();
    const network = useActiveTonNetwork();
    const canSeeBattery = useCanSeeBattery();
    const api = useActiveApi();
    const { mainnetConfig } = useAppContext();
    const flagOn = mainnetConfig.flags.pq_ton_enabled === true;
    const eligible =
        flagOn &&
        isQuantumReadinessAccount(account) &&
        network === Network.MAINNET &&
        canSeeBattery === true;
    const address = account.activeTonWallet?.rawAddress;

    const { data: hasAssets } = useQuery(
        [QueryKey.quantumReadiness, 'assets', address],
        async () => {
            const values = await getMigrationWallets({ api, addresses: [address!] });
            return values.some(hasTonWalletAssets);
        },
        { enabled: eligible && !!address, staleTime: 60_000 }
    );

    return eligible && hasAssets === true;
};

/**
 * Ready only when the wallet's own record, matched by the hash of its body,
 * is found among the wallet's transactions; it stays once found. The hash
 * comes from the phrase, so a wallet whose phrase was never unlocked here
 * is not ready, even if another app published for it: the backup then
 * finds that record after the password and sends nothing. Preparing lasts
 * while a sent record is fresh: the transactions are asked again every few
 * seconds until the record shows or the mark runs out. `undefined` while the
 * status loads, when tonapi does not answer, or when the account is not
 * offered the feature.
 */
export const useQuantumReadinessStatus = (): QuantumReadinessStatus | undefined => {
    const offered = useIsQuantumReadinessOffered();
    const account = useActiveAccount();
    const api = useActiveApi();
    const sdk = useAppSdk();
    const client = useQueryClient();
    const { data: state } = useQuantumReadinessState();
    const address = account.activeTonWallet?.rawAddress;
    const verified = !!address && state?.verifiedRecords?.[address] !== undefined;
    const recordHash = address ? state?.recordHashes?.[address] : undefined;
    const sentAt = address ? state?.sentAtByWallet?.[address] : undefined;

    const [now, setNow] = useState(() => Date.now());
    const pending = sentAt !== undefined && now - sentAt < RESERVE_KEYS_SENT_WINDOW_MS;

    const found = useQuery(
        [QueryKey.quantumReadiness, address, recordHash],
        () => findReserveKeysRecord(api, address!, recordHash!, STATUS_SEARCH_PAGES),
        {
            enabled: offered && !!address && !!recordHash && !verified,
            refetchInterval: (_data, query) =>
                query.state.status === 'error'
                    ? UNKNOWN_RETRY_MS
                    : pending
                    ? RECHECK_INTERVAL_MS
                    : false,
            onSuccess: async isFound => {
                if (!address || !recordHash) return;
                if (isFound) {
                    await rememberVerified(sdk.storage, address, recordHash);
                } else if (
                    sentAt !== undefined &&
                    Date.now() - sentAt >= RESERVE_KEYS_SENT_WINDOW_MS
                ) {
                    await forgetSent(sdk.storage, address, sentAt);
                } else {
                    return;
                }
                await client.invalidateQueries([QueryKey.quantumReadinessState]);
            }
        }
    );
    const { refetch } = found;

    // A mark that runs out gets one fresh answer before it is dropped.
    useEffect(() => {
        if (sentAt === undefined) return undefined;
        const left = sentAt + RESERVE_KEYS_SENT_WINDOW_MS - Date.now();
        const expire = () => {
            setNow(Date.now());
            void refetch();
        };
        if (left <= 0) {
            expire();
            return undefined;
        }
        const handle = window.setTimeout(expire, left);
        return () => window.clearTimeout(handle);
    }, [sentAt, refetch]);

    if (!offered || !address || state === undefined) return undefined;
    if (verified || found.data === true) return 'ready';
    if (pending) return 'preparing';
    if (!recordHash) return 'not-ready';
    if (found.isError || found.data === undefined || sentAt !== undefined) return undefined;
    return 'not-ready';
};

/** The home banner shows while the wallet is not ready, until its owner closes it. */
export const useIsQuantumBannerVisible = (): boolean => {
    const status = useQuantumReadinessStatus();
    const account = useActiveAccount();
    const { data: state } = useQuantumReadinessState();
    const address = account.activeTonWallet?.rawAddress;
    return (
        status === 'not-ready' &&
        !!address &&
        state !== undefined &&
        state.bannerClosedWallets?.[address] !== true
    );
};

export const useCloseQuantumBanner = () => {
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const client = useQueryClient();

    return useMutation(async () => {
        const address = account.activeTonWallet?.rawAddress;
        if (!address) return;
        await updateState(sdk.storage, state => ({
            ...state,
            bannerClosedWallets: { ...state.bannerClosedWallets, [address]: true }
        }));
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
 * Publishes the TEP-911 record: a 0.001 TON message from the active TON
 * wallet to itself, which Battery sends and pays for.
 *
 * Before the password: no fresh record of this wallet may be on its way,
 * a record already found on chain ends here, and Battery must accept a
 * record of the same size with every emulated action succeeding, the
 * 0.001 TON included. One password prompt unlocks the phrase; the record
 * derived from it is looked for among the wallet's transactions, and only
 * when it is not there do the same keys sign the Battery login, when the
 * wallet has none yet, and the message.
 *
 * The sent mark is written before the request: from there the record may
 * land whatever happens to the reply, so the wallet waits for the index
 * instead of being offered again. Only a refusal that proves nothing left
 * drops the mark.
 *
 * Resolves `already-ready` when the wallet's own record is on chain, and rejects
 * with `ReserveKeysSendError` when the record did not go out.
 */
export const useBackUpReserveKeys = () => {
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const network = useActiveTonNetwork();
    const api = useActiveApi();
    const batteryApi = useBatteryApi();
    const batteryServiceConfig = useBatteryServiceConfig();
    const batteryUnitTonRate = useBatteryUnitTonRate();
    const { data: authToken } = useBatteryAuthToken();
    const { mutateAsync: requestAuthToken } = useRequestBatteryAuthToken();
    const rawTransactionService = useTonRawTransactionService();
    const client = useQueryClient();

    return useMutation<'sent' | 'already-ready', Error>(async () => {
        if (!isQuantumReadinessAccount(account) || network !== Network.MAINNET) {
            throw new Error('Quantum readiness is not offered for this account');
        }
        const wallet = account.activeTonWallet;
        const address = Address.parse(wallet.rawAddress);
        const refreshState = () => client.invalidateQueries([QueryKey.quantumReadinessState]);

        const state = await readState(sdk.storage);
        if (state.verifiedRecords?.[wallet.rawAddress] !== undefined) {
            return 'already-ready';
        }
        const sentAt = state.sentAtByWallet?.[wallet.rawAddress];
        if (sentAt !== undefined && Date.now() - sentAt < RESERVE_KEYS_SENT_WINDOW_MS) {
            return 'sent';
        }
        const isPublished = async (recordHash: string) => {
            let isFound: boolean;
            try {
                isFound = await findReserveKeysRecord(
                    api,
                    wallet.rawAddress,
                    recordHash,
                    UNLOCK_SEARCH_PAGES
                );
            } catch (e) {
                throw new ReserveKeysSendError('failed', e);
            }
            if (isFound) {
                await rememberVerified(sdk.storage, wallet.rawAddress, recordHash);
                await refreshState();
            }
            return isFound;
        };
        const knownHash = state.recordHashes?.[wallet.rawAddress];
        if (knownHash && (await isPublished(knownHash))) {
            return 'already-ready';
        }

        const { excessAccount, messageTtl } = requireBatteryServiceConfig(batteryServiceConfig);
        const batterySender = (token: string, signer: CellSigner) =>
            new BatteryMessageSender(
                { excessAddress: excessAccount, messageTtl, authToken: token, batteryUnitTonRate },
                { tonApi: api, batteryApi },
                wallet,
                signer
            );
        const selfMessage = (body: Cell): TonRawTransaction => ({
            to: address,
            value: RESERVE_KEYS_AMOUNT,
            bounce: false,
            body
        });
        const ensureBatterySends = async (token: string, body: Cell) => {
            let actions;
            try {
                const estimation = await rawTransactionService.estimate(
                    batterySender(token, estimationSigner),
                    selfMessage(body)
                );
                actions = estimation.event?.actions ?? [];
            } catch (e) {
                throw new ReserveKeysSendError(isBatteryRefusal(e) ? 'battery' : 'failed', e);
            }
            if (actions.length === 0 || actions.some(action => action.status !== 'ok')) {
                throw new ReserveKeysSendError('failed');
            }
        };

        if (authToken) {
            await ensureBatterySends(authToken, placeholderReserveKeysBody(address, network));
        }

        const secret = await getAccountSecret(sdk, account.id);
        if (secret.type !== 'mnemonic') {
            throw new Error('Unexpected secret type');
        }
        // The scheme follows the one that made the wallet key, never a guess
        // from the words: a phrase can be valid in both dictionaries.
        const scheme: ReserveKeyScheme = await resolveMnemonicType(
            secret.mnemonic,
            account.type === 'multichain' ? 'bip39' : account.mnemonicType
        );
        const keyPair = await mnemonicToKeypair(secret.mnemonic, scheme);

        let body: Cell;
        try {
            body = await deriveReserveKeysBody(secret.mnemonic, scheme, address, network);
        } catch (e) {
            throw new ReserveKeysSendError('failed', e);
        }
        const recordHash = reserveKeysRecordHash(body);
        if (recordHash !== knownHash) {
            await rememberRecordHash(sdk.storage, wallet.rawAddress, recordHash);
            if (await isPublished(recordHash)) {
                return 'already-ready';
            }
        }

        let token = authToken;
        if (!token) {
            try {
                token = await requestAuthToken({
                    wallet,
                    signer: async (data: Buffer) => sign(sha256_sync(data), keyPair.secretKey)
                });
            } catch (e) {
                throw new ReserveKeysSendError(isBatteryRefusal(e) ? 'battery' : 'failed', e);
            }
            await ensureBatterySends(token, body);
        }

        const signer: CellSigner = Object.assign(
            async (message: Cell) => sign(message.hash(), keyPair.secretKey),
            { type: 'cell' as const }
        );

        await markSent(sdk.storage, wallet.rawAddress);
        await refreshState();
        try {
            await rawTransactionService.send(
                batterySender(token, signer),
                zeroFeeEstimation,
                selfMessage(body)
            );
        } catch (e) {
            if (provenNotSent(e)) {
                await forgetSent(sdk.storage, wallet.rawAddress);
                await refreshState();
                throw new ReserveKeysSendError(
                    e instanceof HttpBodyError || e instanceof NotEnoughBatteryBalanceError
                        ? 'battery'
                        : 'failed',
                    e
                );
            }
        }

        await client.invalidateQueries([QueryKey.batteryBalance]);
        return 'sent';
    });
};
