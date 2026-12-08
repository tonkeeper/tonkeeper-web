/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Where the section was entered from:
 *
 * - main_banner: a promo banner on the wallet main screen whose action opens Perps
 * - main_carousel: the Perps market carousel on the wallet main screen (its title opens the Perps home, a card opens that market)
 * - main_positions: the open positions block on the wallet main screen, shown instead of the carousel once the wallet has positions (its title opens the Perps home, a row opens that market)
 * - asset_page: the Perps entry on an asset detail screen, which opens that asset's market
 * - search: a perpetual picked in the Trading catalog (found by search or listed under Perpetuals), however the catalog was opened
 * - trade_tab: the Perps tile or the Perps market shelf on the Trade tab
 * - loyalty: a Perps link opened by the Loyalty section (its Trade perps button)
 * - other: anywhere else: any other link (from outside the app or from another dApp), a push, a QR scan, a story button, a live activity, a funding operation in the wallet history
 *
 */
export type PerpsEntryPointSchema = 'main_banner' | 'main_carousel' | 'main_positions' | 'asset_page' | 'search' | 'trade_tab' | 'loyalty' | 'other';
