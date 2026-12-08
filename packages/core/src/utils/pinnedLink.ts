const PINNED_HOST = 'tonkeeper.com';

/**
 * The remote value when it is an https link on `tonkeeper.com` itself (no
 * credentials, no other port, no subdomain or lookalike host), otherwise the
 * link built into the app.
 */
export const pinnedTonkeeperLink = (remote: string | undefined | null, builtIn: string): string => {
    if (!remote) return builtIn;
    try {
        const url = new URL(remote);
        const pinned =
            url.protocol === 'https:' &&
            url.hostname === PINNED_HOST &&
            url.port === '' &&
            url.username === '' &&
            url.password === '';
        return pinned ? url.href : builtIn;
    } catch {
        return builtIn;
    }
};
