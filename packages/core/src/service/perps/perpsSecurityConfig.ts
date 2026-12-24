import { Address } from '@ton/core';
import nacl from 'tweetnacl';

import { AppKey } from '../../Keys';
import type { IStorage } from '../../Storage';
import { seeIfValidTronAddress } from '../../utils/common';

/**
 * `perps_security` of the boot configuration as the backend serves it: a
 * base64 JSON payload and an ed25519 signature over the payload's decoded
 * bytes by the key `key_version` names.
 */
export interface PerpsSecurityBlock {
    payload: string;
    signature: string;
    key_version: number;
}

/** A market as the backend signed it. Amounts are plain decimal strings. */
export interface PerpsSignedMarket {
    readonly marketId: number;
    readonly symbol: string;
    readonly priceDecimals: number;
    readonly sizeDecimals: number;
    readonly quoteDecimals: number;
    readonly minBaseAmount: string;
    readonly minQuoteAmount: string;
    readonly maxLeverage: number;
}

/** The role the aggregator's contract plays in a deposit it fills from an EVM chain. */
export type PerpsRelayRouter = 'erc20_router' | 'approval_proxy' | 'relay_receiver';

const RELAY_ROUTER_ROLES: ReadonlySet<string> = new Set<PerpsRelayRouter>([
    'erc20_router',
    'approval_proxy',
    'relay_receiver'
]);

/**
 * The contracts a perps deposit may name and the markets Perps may trade, as
 * the backend signed them. EVM addresses are lowercase.
 */
export interface PerpsSecurityConfig {
    readonly version: number;
    readonly hermesDelegate: string;
    /** The chains the delegate is deployed on, as asset ids spell them (`eth`, `arb`, …). */
    readonly hermesDelegateChains: ReadonlySet<string>;
    readonly changePubKeyContract: string;
    readonly lighterGateway?: string;
    /** Raw `workchain:hex` addresses. */
    readonly relayTonDepositories: ReadonlySet<string>;
    /** Raw `workchain:hex` addresses of the Omniston escrows a USD₮ transfer on TON may pay. */
    readonly tonOmnistonEscrows: ReadonlySet<string>;
    readonly relayEvmDepositories: Readonly<Record<string, ReadonlySet<string>>>;
    /** Per chain, each router's address and its one role. An address signed under two roles is left out. */
    readonly relayEvmRouters: Readonly<Record<string, ReadonlyMap<string, PerpsRelayRouter>>>;
    /** Base58, as written. */
    readonly relayTronDepositories: ReadonlySet<string>;
    readonly relayBitcoinDepositories: ReadonlySet<string>;
    readonly relayLighterAccounts: ReadonlySet<number>;
    /** Empty when the block lists no markets. A market listed twice is left out. */
    readonly markets: ReadonlyMap<number, PerpsSignedMarket>;
}

/** Market ids a Lighter transaction can carry. */
export const PERPS_SIGNABLE_MARKET_IDS = { min: 0, max: 32767 } as const;

const MAX_MARKET_DECIMALS = 18;
const MAX_MARKET_LEVERAGE = 10000;
const MAX_AMOUNT_LENGTH = 38;

const TRUSTED_KEYS: Readonly<Record<number, string>> = {
    1: 'TSVyO+TGwwp9YCd5J25nUplZ66onplW1fJqtovYyqPc='
};

const EVM_CHAINS: ReadonlySet<string> = new Set([
    'eth',
    'base',
    'arb',
    'bsc',
    'polygon',
    'avax',
    'robinhood'
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const evmAddress = (value: unknown): string | undefined =>
    typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value)
        ? value.toLowerCase()
        : undefined;

const base64Bytes = (value: unknown): Uint8Array | undefined => {
    if (typeof value !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return undefined;
    try {
        return Uint8Array.from(Buffer.from(value, 'base64'));
    } catch {
        return undefined;
    }
};

const tonRawAddress = (value: string): string | undefined => {
    try {
        return Address.parse(value).toRawString();
    } catch {
        return undefined;
    }
};

const bitcoinAddress = (value: string): string | undefined => {
    if (/^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(value)) return value;
    const bech32 = value.toLowerCase();
    const oneCase = value === bech32 || value === value.toUpperCase();
    return oneCase && /^bc1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{8,87}$/.test(bech32)
        ? bech32
        : undefined;
};

export const isPlainPerpsAmount = (value: unknown): value is string =>
    typeof value === 'string' &&
    value.length <= MAX_AMOUNT_LENGTH &&
    /^[0-9]+(\.[0-9]+)?$/.test(value);

const integerIn = (value: unknown, min: number, max: number): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

const signedMarket = (entry: unknown): PerpsSignedMarket | undefined => {
    if (!isRecord(entry)) return undefined;
    const {
        market_id: marketId,
        symbol,
        price_decimals: priceDecimals,
        size_decimals: sizeDecimals,
        quote_decimals: quoteDecimals,
        min_base_amount: minBaseAmount,
        min_quote_amount: minQuoteAmount,
        max_leverage: maxLeverage
    } = entry;
    const valid =
        integerIn(marketId, PERPS_SIGNABLE_MARKET_IDS.min, PERPS_SIGNABLE_MARKET_IDS.max) &&
        typeof symbol === 'string' &&
        symbol.trim() !== '' &&
        integerIn(priceDecimals, 0, MAX_MARKET_DECIMALS) &&
        integerIn(sizeDecimals, 0, MAX_MARKET_DECIMALS) &&
        integerIn(quoteDecimals, 0, MAX_MARKET_DECIMALS) &&
        isPlainPerpsAmount(minBaseAmount) &&
        isPlainPerpsAmount(minQuoteAmount) &&
        integerIn(maxLeverage, 0, MAX_MARKET_LEVERAGE);
    if (!valid) return undefined;
    return {
        marketId,
        symbol,
        priceDecimals,
        sizeDecimals,
        quoteDecimals,
        minBaseAmount,
        minQuoteAmount,
        maxLeverage
    };
};

const marketsOf = (config: Record<string, unknown>): Map<number, PerpsSignedMarket> => {
    const entries = Array.isArray(config.markets) ? config.markets : [];
    const markets = new Map<number, PerpsSignedMarket>();
    const repeated = new Set<number>();
    for (const entry of entries) {
        const market = signedMarket(entry);
        if (!market) continue;
        if (markets.has(market.marketId)) repeated.add(market.marketId);
        markets.set(market.marketId, market);
    }
    repeated.forEach(marketId => markets.delete(marketId));
    return markets;
};

interface Depository {
    chain: string;
    address: string;
}

const depositoriesOf = (config: Record<string, unknown>): Depository[] =>
    (Array.isArray(config.relay_depositories) ? config.relay_depositories : []).filter(
        (entry): entry is Depository =>
            isRecord(entry) && typeof entry.chain === 'string' && typeof entry.address === 'string'
    );

const relayRoutersOf = (
    config: Record<string, unknown>
): Record<string, Map<string, PerpsRelayRouter>> => {
    const entries = Array.isArray(config.relay_routers) ? config.relay_routers : [];
    const roles: Record<string, Map<string, Set<PerpsRelayRouter>>> = {};
    for (const entry of entries) {
        if (!isRecord(entry) || typeof entry.chain !== 'string') continue;
        const address = EVM_CHAINS.has(entry.chain) ? evmAddress(entry.address) : undefined;
        const role = entry.type;
        if (!address || typeof role !== 'string' || !RELAY_ROUTER_ROLES.has(role)) continue;
        const onChain = (roles[entry.chain] ??= new Map());
        if (!onChain.has(address)) onChain.set(address, new Set());
        onChain.get(address)!.add(role as PerpsRelayRouter);
    }
    const routers: Record<string, Map<string, PerpsRelayRouter>> = {};
    for (const [chain, byAddress] of Object.entries(roles)) {
        const single = new Map<string, PerpsRelayRouter>();
        byAddress.forEach((listed, address) => {
            if (listed.size === 1) single.set(address, [...listed][0]);
        });
        if (single.size > 0) routers[chain] = single;
    }
    return routers;
};

const tonOmnistonEscrowsOf = (config: Record<string, unknown>): Set<string> => {
    const entries = Array.isArray(config.omniston_escrows) ? config.omniston_escrows : [];
    const escrows = new Set<string>();
    for (const entry of entries) {
        if (!isRecord(entry) || entry.chain !== 'ton') continue;
        const address =
            typeof entry.address === 'string' ? tonRawAddress(entry.address) : undefined;
        if (address) escrows.add(address);
    }
    return escrows;
};

const parse = (payload: Uint8Array): PerpsSecurityConfig | undefined => {
    let config: unknown;
    try {
        config = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payload));
    } catch {
        return undefined;
    }
    if (!isRecord(config) || !isRecord(config.contracts)) return undefined;
    const { version, network, contracts } = config;
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
        return undefined;
    }
    if (network !== 'mainnet') return undefined;

    const delegate = contracts.hermes_delegate;
    const hermesDelegate = isRecord(delegate) ? evmAddress(delegate.address) : undefined;
    if (!isRecord(delegate) || !hermesDelegate || !Array.isArray(delegate.chains)) return undefined;

    const changePubKey = contracts.lighter_change_pub_key;
    const changePubKeyContract =
        isRecord(changePubKey) && changePubKey.chain === 'eth'
            ? evmAddress(changePubKey.address)
            : undefined;
    if (!changePubKeyContract) return undefined;

    const gateway = contracts.lighter_gateway;
    const depositories = depositoriesOf(config);
    const on = (chain: string) => depositories.filter(entry => entry.chain === chain);
    const defined = <T>(values: (T | undefined)[]): T[] =>
        values.filter((value): value is T => value !== undefined);

    const relayEvmDepositories: Record<string, Set<string>> = {};
    for (const entry of depositories) {
        const address = EVM_CHAINS.has(entry.chain) ? evmAddress(entry.address) : undefined;
        if (address) (relayEvmDepositories[entry.chain] ??= new Set()).add(address);
    }

    return {
        version,
        hermesDelegate,
        hermesDelegateChains: new Set(
            delegate.chains.filter((chain): chain is string => typeof chain === 'string')
        ),
        changePubKeyContract,
        lighterGateway:
            isRecord(gateway) && gateway.chain === 'eth' ? evmAddress(gateway.address) : undefined,
        relayTonDepositories: new Set(
            defined(on('ton').map(entry => tonRawAddress(entry.address)))
        ),
        tonOmnistonEscrows: tonOmnistonEscrowsOf(config),
        relayEvmDepositories,
        relayEvmRouters: relayRoutersOf(config),
        relayTronDepositories: new Set(
            on('tron')
                .map(entry => entry.address)
                .filter(seeIfValidTronAddress)
        ),
        relayBitcoinDepositories: new Set(
            defined(on('btc').map(entry => bitcoinAddress(entry.address)))
        ),
        relayLighterAccounts: new Set(
            on('lighter')
                .filter(entry => /^[1-9][0-9]{0,15}$/.test(entry.address))
                .map(entry => Number(entry.address))
        ),
        markets: marketsOf(config)
    };
};

const verifyBlock = (block: PerpsSecurityBlock): PerpsSecurityConfig | undefined => {
    const key = base64Bytes(TRUSTED_KEYS[block.key_version]);
    const payload = base64Bytes(block.payload);
    const signature = base64Bytes(block.signature);
    if (!key || !payload || !signature || signature.length !== nacl.sign.signatureLength) {
        return undefined;
    }
    try {
        if (!nacl.sign.detached.verify(payload, signature, key)) return undefined;
    } catch {
        return undefined;
    }
    return parse(payload);
};

/** The kept and the served block, and the ones that just replaced them. */
const READ_BLOCKS_REMEMBERED = 4;
const readBlocks: { block: PerpsSecurityBlock; config: PerpsSecurityConfig | undefined }[] = [];

/**
 * `undefined` for a block whose signature does not hold, or whose payload is
 * not the config. A block is verified once: the trading path reads the
 * config on every quote.
 */
export const readPerpsSecurityBlock = (
    block: PerpsSecurityBlock | undefined | null
): PerpsSecurityConfig | undefined => {
    if (!block) return undefined;
    const known = readBlocks.find(
        read =>
            read.block.key_version === block.key_version &&
            read.block.signature === block.signature &&
            read.block.payload === block.payload
    );
    if (known) return known.config;
    const config = verifyBlock(block);
    readBlocks.unshift({
        block: {
            payload: block.payload,
            signature: block.signature,
            key_version: block.key_version
        },
        config
    });
    readBlocks.length = Math.min(readBlocks.length, READ_BLOCKS_REMEMBERED);
    return config;
};

const isBlock = (value: unknown): value is PerpsSecurityBlock =>
    isRecord(value) &&
    typeof value.payload === 'string' &&
    typeof value.signature === 'string' &&
    typeof value.key_version === 'number';

/**
 * The config in force. The last block that verified is kept, so a served
 * block that fails its signature, or is older than the kept one, leaves the
 * kept one in force. `undefined` when no block has ever verified: a deposit
 * that needs a signed address, and every trade, is then refused.
 */
export const verifiedPerpsSecurityConfig = async (
    storage: IStorage,
    served: PerpsSecurityBlock | undefined | null
): Promise<PerpsSecurityConfig | undefined> => {
    const stored: unknown = await storage.get(AppKey.PERPS_SECURITY_BLOCK);
    const kept = isBlock(stored) ? readPerpsSecurityBlock(stored) : undefined;
    const fresh = isBlock(served) ? readPerpsSecurityBlock(served) : undefined;
    if (!fresh || (kept && fresh.version < kept.version)) return kept;
    if (!isBlock(stored) || stored.payload !== served!.payload) {
        await storage.set(AppKey.PERPS_SECURITY_BLOCK, served);
    }
    return fresh;
};

let servedBlock: PerpsSecurityBlock | undefined;
let configDownloaded = false;
let markConfigDownloaded: () => void = () => undefined;
const configDownload = new Promise<void>(resolve => {
    markConfigDownloaded = resolve;
});

/** Hands Perps the `perps_security` of every mainnet boot config the app downloads. */
export const servePerpsSecurityBlock = (block: PerpsSecurityBlock | undefined | null): void => {
    servedBlock = block ?? undefined;
    configDownloaded = true;
    markConfigDownloaded();
};

/**
 * The config in force for trading. With nothing that verifies before the
 * app's first boot config download, it waits for that download and reads
 * again instead of refusing: the block comes only with the boot config.
 */
export const perpsSecurityConfigInForce = async (
    storage: IStorage
): Promise<PerpsSecurityConfig | undefined> => {
    const wasDownloaded = configDownloaded;
    const config = await verifiedPerpsSecurityConfig(storage, servedBlock);
    if (config || wasDownloaded) return config;
    await configDownload;
    return verifiedPerpsSecurityConfig(storage, servedBlock);
};
