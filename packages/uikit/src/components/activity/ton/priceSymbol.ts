import { BRAND_CONFIG } from '@tonkeeper/core/dist/config/brand';
import { CurrencyType, Price } from '@tonkeeper/core/dist/tonApiV2';

export const getPriceSymbol = (amount: Price) =>
    amount.currencyType === CurrencyType.Native ? BRAND_CONFIG.coinSymbol : amount.tokenName;
