import type { TonendpointConfig } from '../../tonkeeperApi/tonendpoint';

/**
 * What the boot config lets the user do with Perps: everything, look at the
 * markets only (`restricted`: deposits and trading are off for the user's
 * region), or nothing.
 */
export type PerpsAccess = 'available' | 'restricted' | 'hidden';

const isPerpsAccess = (value: unknown): value is PerpsAccess =>
    value === 'available' || value === 'restricted' || value === 'hidden';

/**
 * Without a `feature_access` block, `flags.perps_enabled` decides alone. With
 * one, its Perps state decides, and a state it does not name hides Perps, as
 * on the native apps.
 */
export const perpsAccessOf = (
    config: Pick<TonendpointConfig, 'flags' | 'feature_access'>
): PerpsAccess => {
    if (config.feature_access == null) {
        return config.flags?.perps_enabled ? 'available' : 'hidden';
    }
    const state = config.feature_access.perps?.state;
    return isPerpsAccess(state) ? state : 'hidden';
};
