import { FC, useCallback, useEffect, useState } from 'react';

import {
    MultichainSeedGroup,
    NewMultichainNetwork
} from '@tonkeeper/core/dist/service/multichainNewNetworks';
import { orderMultichainChains } from '@tonkeeper/core/dist/chains/multichain-chain-order';
import { UserCancelledError } from '@tonkeeper/core/dist/errors/UserCancelledError';

import { useAtomValue } from '../../../../libs/useAtom';
import { keychainPasswordModal$ } from '../../../../state/keychainPasswordModal';
import {
    useAddMissingMultichainNetworks,
    useMultichainSeedsMissingNetworks
} from '../../../../state/multichainNewNetworks';
import { MultichainNewNetworksModal, NewNetworksPhase } from './MultichainNewNetworksModal';

const MIN_LOADING_MS = 3000;

/**
 * Shown at most once per app session, however many times the shell
 * remounts the multichain branch. Closing it does not persist anything: a
 * seed still missing networks gets the screen again on the next launch.
 */
let shownThisSession = false;

/**
 * Adds the networks that joined the multichain wallet to seeds created
 * before them. The pass needs the seed (Solana is derived from it), so it
 * asks for the password; the screen explains the wait and celebrates the
 * result. Closing early leaves the pass running.
 *
 * `afterKeychainPasswordModal` is for the shell that mounts the keychain
 * password modal: that modal cannot be put off and its last step checks the
 * password too, so the pass waits until it has nothing to show.
 */
export const MultichainNewNetworksPrompt: FC<{ afterKeychainPasswordModal?: boolean }> = ({
    afterKeychainPasswordModal = false
}) => {
    const passwordModal = useAtomValue(keychainPasswordModal$);
    const canStart = !afterKeychainPasswordModal || passwordModal === 'clear';
    const { data: groups, refetch } = useMultichainSeedsMissingNetworks();
    const { mutateAsync: addNetworks } = useAddMissingMultichainNetworks();

    const [networks, setNetworks] = useState<NewMultichainNetwork[] | null>(null);
    const [isOpen, setIsOpen] = useState(false);
    const [phase, setPhase] = useState<NewNetworksPhase>({ kind: 'loading' });

    const run = useCallback(
        async (
            target: () => Promise<MultichainSeedGroup[]>,
            alreadyAdded: NewMultichainNetwork[]
        ) => {
            setPhase({ kind: 'loading' });
            const started = Date.now();
            let next: NewNetworksPhase;
            try {
                const pending = await target();
                // Nothing left to add means an earlier pass finished in the background.
                const added = pending.length > 0 ? await addNetworks(pending) : alreadyAdded;
                next = added.length > 0 ? { kind: 'added', networks: added } : { kind: 'error' };
            } catch (e) {
                // A cancelled password prompt (a tap or a route change) never reached the
                // server; the networks are offered again on the next launch.
                if (e instanceof UserCancelledError) {
                    setIsOpen(false);
                    return;
                }
                next = { kind: 'error' };
            }
            const remaining = MIN_LOADING_MS - (Date.now() - started);
            if (remaining > 0) {
                await new Promise(resolve => setTimeout(resolve, remaining));
            }
            setPhase(next);
        },
        [addNetworks]
    );

    useEffect(() => {
        if (!canStart || shownThisSession || !groups || groups.length === 0) return;
        shownThisSession = true;
        const missing = orderMultichainChains(groups.flatMap(group => group.missing));
        setNetworks(missing);
        setIsOpen(true);
        void run(async () => groups, missing);
    }, [canStart, groups, run]);

    // A retry works from what is missing now: a seed the first pass covered
    // is not registered again.
    if (!networks) return null;

    const retry = () =>
        void run(async () => {
            const { data } = await refetch();
            if (!data) throw new Error('missing networks are unknown');
            return data;
        }, networks);

    return (
        <MultichainNewNetworksModal
            isOpen={isOpen}
            onClose={() => setIsOpen(false)}
            onRetry={retry}
            networks={networks}
            phase={phase}
        />
    );
};
