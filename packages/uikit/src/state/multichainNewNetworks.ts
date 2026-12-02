import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    MultichainSeedGroup,
    NEW_MULTICHAIN_NETWORKS,
    NewMultichainNetwork,
    addMissingMultichainNetworks,
    multichainSeedsMissingNetworks,
    resolveMultichainSeedMnemonics
} from '@tonkeeper/core/dist/service/multichainNewNetworks';
import { orderMultichainChains } from '@tonkeeper/core/dist/chains/multichain-chain-order';
import { storedMultichainRegistrationChains } from '@tonkeeper/core/dist/service/chainkit/multichainApiAuth';

import { useAppSdk } from '../hooks/appSdk';
import { useAnalyticsTrack } from '../hooks/analytics';
import { useAccountsStorage } from '../hooks/useStorage';
import { QueryKey } from '../libs/queryKey';

/** Seeds in the profile that still lack a new network. */
export const useMultichainSeedsMissingNetworks = () => {
    const sdk = useAppSdk();
    const storage = useAccountsStorage();
    return useQuery<MultichainSeedGroup[], Error>(
        [QueryKey.account, QueryKey.multichainNewNetworks],
        async () => multichainSeedsMissingNetworks(sdk.storage, await storage.getAccounts())
    );
};

/**
 * Adds the new networks to every given seed, asking for the password at
 * most once. Resolves with the networks that are no longer missing; a seed
 * that fails keeps its networks missing and the error surfaces only when
 * nothing at all was added.
 */
export const useAddMissingMultichainNetworks = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    const track = useAnalyticsTrack();
    return useMutation<NewMultichainNetwork[], Error, MultichainSeedGroup[]>(async groups => {
        const mnemonics = await resolveMultichainSeedMnemonics(sdk, groups);
        const added = new Set<NewMultichainNetwork>();
        let failure: unknown;
        for (const [index, group] of groups.entries()) {
            try {
                await addMissingMultichainNetworks(sdk, group, mnemonics[index]);
                group.missing.forEach(network => added.add(network));
            } catch (e) {
                console.error('adding new multichain networks failed', e);
                // The analytics schemas have no event of this flow's own. A failed
                // seed is reported even when another seed in the same pass succeeds.
                void track({
                    eventName: 'custom_error',
                    severity: 'error',
                    error_code: 'new_networks_add_failed',
                    error_message: e instanceof Error ? e.message : String(e),
                    other_metadata: JSON.stringify({ networks: group.missing })
                });
                failure ??= e;
            }
        }
        await client.invalidateQueries([QueryKey.account]);
        await client.invalidateQueries([QueryKey.multichainWalletAssets]);
        if (added.size === 0 && failure) {
            throw failure instanceof Error ? failure : new Error(String(failure));
        }
        return orderMultichainChains([...added]);
    });
};

/**
 * New networks the backend has not been asked to index for the account's
 * wallet. Funds received on one would not show up until the networks are
 * added, so Receive leaves them out. A wallet with no stored registration
 * counts all of them, as the upgrade pass does.
 */
export const useUnregisteredMultichainNetworks = (walletId: string | undefined) => {
    const sdk = useAppSdk();
    return useQuery<NewMultichainNetwork[], Error>(
        [QueryKey.account, QueryKey.multichainNewNetworks, walletId],
        async () => {
            const registered = await storedMultichainRegistrationChains(sdk.storage, walletId!);
            return registered
                ? NEW_MULTICHAIN_NETWORKS.filter(network => !registered.has(network))
                : [...NEW_MULTICHAIN_NETWORKS];
        },
        { enabled: !!walletId }
    );
};
