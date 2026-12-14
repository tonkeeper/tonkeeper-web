import { TranslatableError } from './TranslatableError';

/**
 * The Battery refuses to price a gasless transfer: the jetton balance can't cover the amount plus
 * the commission. The fee method is unusable for this transfer, so the caller picks another one.
 */
export class NotEnoughGaslessBalanceError extends Error implements TranslatableError {
    public translate = 'confirm_error_insufficient_balance_light';

    constructor(message: string) {
        super(message);
        this.name = 'NotEnoughGaslessBalanceError';
    }
}
