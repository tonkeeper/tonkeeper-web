import { multichainServicesOrigin } from '../multichainEndpoints';

export const perpsApiBasePath = (): string =>
    `${multichainServicesOrigin()}/tk-perps/public-api/v1`;
