/**
 * A wallet notification from the backend: the same string map the mobile pushes carry, plus a
 * ready title and body localized for the subscription. Desktop reads it from the device's
 * realtime channel as `{ v: 1, event: 'push', data }`.
 */
export interface WalletPush {
    /** Same id for every resend of one event, so a repeat is shown once. */
    pushId: string;
    kind: string;
    title: string;
    body: string;
    /** Absent for pushes that are not about a wallet, such as marketing. */
    walletId?: string;
    /** `<walletId>` for account 0, `<walletId>:<n>` for another account of the wallet. */
    accountId?: string;
    /** Show only while the user is not looking at the app. */
    backgroundOnly: boolean;
    urgent: boolean;
    sentAt?: number;
    /** After this moment the push is stale and is not shown. No value: it never goes stale. */
    expiresAt?: number;
    /** Only app links; any other scheme is dropped. */
    deeplink?: string;
}

const MAX_ID_LENGTH = 200;
const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 1000;
const MAX_LINK_LENGTH = 2000;
const WALLET_ID = /^[a-z2-7]{36}$/;
const ACCOUNT_ID = /^[a-z2-7]{36}(:\d{1,9})?$/;
const APP_LINK_SCHEME = 'tonkeeper:';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (data: Record<string, unknown>, key: string, maxLength: number) => {
    const value = data[key];
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed && trimmed.length <= maxLength ? trimmed : undefined;
};

const matching = (value: string | undefined, pattern: RegExp) =>
    value !== undefined && pattern.test(value) ? value : undefined;

const time = (value: string | undefined) => {
    if (value === undefined) return undefined;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
};

const appLink = (value: string | undefined) => {
    if (value === undefined) return undefined;
    try {
        return new URL(value).protocol === APP_LINK_SCHEME ? value : undefined;
    } catch {
        return undefined;
    }
};

export const parseWalletPush = (data: unknown): WalletPush | undefined => {
    if (!isRecord(data)) return undefined;

    const pushId = text(data, 'push_id', MAX_ID_LENGTH);
    const kind = text(data, 'kind', MAX_ID_LENGTH);
    const title = text(data, 'title', MAX_TITLE_LENGTH);
    const body = text(data, 'body', MAX_BODY_LENGTH);
    if (!pushId || !kind || (!title && !body)) return undefined;

    const expiresAtText = text(data, 'expires_at', MAX_ID_LENGTH);
    const expiresAt = time(expiresAtText);
    // A deadline that cannot be read must not turn into "never stale".
    if (expiresAtText !== undefined && expiresAt === undefined) return undefined;

    return {
        pushId,
        kind,
        title: title ?? '',
        body: body ?? '',
        walletId: matching(text(data, 'wallet_id', MAX_ID_LENGTH), WALLET_ID),
        accountId: matching(text(data, 'account_id', MAX_ID_LENGTH), ACCOUNT_ID),
        backgroundOnly: data.mode === 'background_only',
        urgent: data.urgent === 'true',
        sentAt: time(text(data, 'sent_at', MAX_ID_LENGTH)),
        expiresAt,
        deeplink: appLink(text(data, 'deeplink', MAX_LINK_LENGTH))
    };
};

/** The `data` of a realtime publication, when it is a push this client understands. */
export const parseWalletPushPublication = (publication: unknown): WalletPush | undefined => {
    if (!isRecord(publication) || publication.v !== 1 || publication.event !== 'push') {
        return undefined;
    }
    return parseWalletPush(publication.data);
};

export const isWalletPushExpired = (push: WalletPush, now: number) =>
    push.expiresAt !== undefined && push.expiresAt <= now;
