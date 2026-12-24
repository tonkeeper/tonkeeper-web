import {
    AccountApi,
    ActivityApi,
    ClientMetricsApi,
    Configuration,
    ErrorResponse,
    FetchError,
    FundingApi,
    IntegratorApi,
    OrderbookApi,
    OrdersApi,
    PortfolioApi,
    PositionsApi,
    ResponseError,
    ScreensApi,
    TransactionsApi,
    instanceOfErrorResponse
} from '../../perpsApiGenerated';
import {
    MultichainWalletAuthHeadersSource,
    createMultichainAuthorizedFetch
} from '../chainkit/multichainApiAuth';
import { perpsApiBasePath } from './perpsApiBasePath';
import { withPerpsApiVersion } from './perpsApiVersion';
import { withPerpsQuoteClientParams } from './perpsQuoteClientParams';
import { exactOrderIndexFetch } from './perpsWireIndex';
import { perpsServerClock } from './trading/perpsServerClock';

export { perpsApiBasePath };

/**
 * Every tk-perps call is wallet-scoped: the backend resolves the Lighter
 * account from `X-Wallet-ID`. Build the client per call, as the host can
 * change when the boot config answers.
 */
export const createPerpsApi = (
    wallet: MultichainWalletAuthHeadersSource,
    fetchImpl: typeof fetch = fetch
) => {
    const configuration = new Configuration({
        basePath: perpsApiBasePath(),
        fetchApi: createMultichainAuthorizedFetch(
            wallet,
            withPerpsApiVersion(exactOrderIndexFetch(fetchImpl))
        ),
        middleware: [
            {
                pre: async ({ url, init }) => ({ url: withPerpsQuoteClientParams(url), init }),
                post: async ({ response }) => {
                    perpsServerClock.recordResponse(response);
                    return response;
                }
            }
        ]
    });
    return {
        account: new AccountApi(configuration),
        activity: new ActivityApi(configuration),
        clientMetrics: new ClientMetricsApi(configuration),
        funding: new FundingApi(configuration),
        integrator: new IntegratorApi(configuration),
        orderbook: new OrderbookApi(configuration),
        orders: new OrdersApi(configuration),
        portfolio: new PortfolioApi(configuration),
        positions: new PositionsApi(configuration),
        screens: new ScreensApi(configuration),
        transactions: new TransactionsApi(configuration)
    };
};

export type PerpsApi = ReturnType<typeof createPerpsApi>;

const stringDetail = (details: ErrorResponse['details'], key: string): string | undefined => {
    const value = details?.[key];
    return typeof value === 'string' ? value : undefined;
};

/**
 * A refusal or failure of a tk-perps call. `code` and `reason` are the
 * service's machine vocabulary: the catalog code of the envelope, and
 * `details.reason`, where the send contract says what to do next.
 * `message` is fixed per code and only for logs, so nothing branches on it.
 */
export class PerpsApiError extends Error {
    /** `null` when no response arrived. */
    readonly httpStatus: number | null;

    readonly code?: string;

    readonly retryable: boolean;

    readonly reason?: string;

    /** What a validation error names. */
    readonly detail?: string;

    /** The smallest deposit, in dollars, that an `amount_too_low` quote would take. */
    readonly minUsdAmount?: string;

    constructor(httpStatus: number | null, envelope?: ErrorResponse, cause?: unknown) {
        super(
            [
                `perps api: ${httpStatus ?? 'no response'}`,
                envelope?.code,
                envelope?.message ?? undefined
            ]
                .filter(Boolean)
                .join(' ')
        );
        this.name = 'PerpsApiError';
        this.httpStatus = httpStatus;
        this.code = envelope?.code;
        this.retryable = envelope?.retryable ?? false;
        this.reason = stringDetail(envelope?.details, 'reason');
        this.detail = stringDetail(envelope?.details, 'detail');
        this.minUsdAmount = stringDetail(envelope?.details, 'min_usd_amount');
        this.cause = cause;
    }

    get isTransport(): boolean {
        return this.httpStatus === null;
    }

    get isUnauthorized(): boolean {
        return this.httpStatus === 401 || this.httpStatus === 403;
    }

    get isNotFound(): boolean {
        return this.httpStatus === 404;
    }

    get isConflict(): boolean {
        return this.httpStatus === 409;
    }

    private is(value: string): boolean {
        return this.code === value || this.reason === value;
    }

    get isResignRequired(): boolean {
        return this.reason === 'resign_required';
    }

    /** Lighter holds no live integrator approval: it expired or the account revoked it. */
    get isIntegratorNotApproved(): boolean {
        return this.reason === 'integrator_not_approved';
    }

    get isReadOnlyTokenUnavailable(): boolean {
        return this.code === 'readonly_token_unavailable';
    }

    /** Another deposit is creating the Lighter account; refused only until that one closes. */
    get isAccountCreationPending(): boolean {
        return this.is('account_creation_pending');
    }

    get isAddressNotBound(): boolean {
        return this.isConflict && this.is('address_not_bound');
    }

    get isWithdrawalRateLimited(): boolean {
        return !this.retryable && this.is('withdrawal_rate_limited');
    }
}

const readEnvelope = async (response: Response): Promise<ErrorResponse | undefined> => {
    try {
        const body: unknown = await response.clone().json();
        return body && typeof body === 'object' && instanceOfErrorResponse(body)
            ? (body as ErrorResponse)
            : undefined;
    } catch {
        return undefined;
    }
};

export const toPerpsApiError = async (e: unknown): Promise<PerpsApiError> => {
    if (e instanceof PerpsApiError) {
        return e;
    }
    if (e instanceof ResponseError) {
        return new PerpsApiError(e.response.status, await readEnvelope(e.response), e);
    }
    if (e instanceof FetchError) {
        return new PerpsApiError(null, undefined, e.cause);
    }
    return new PerpsApiError(null, undefined, e);
};
