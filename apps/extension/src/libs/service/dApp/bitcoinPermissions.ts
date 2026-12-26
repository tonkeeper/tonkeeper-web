/** Memory-only, one-shot permission tied to the browser's content-script port. */
export interface BitcoinGrant {
    origin: string;
    accountId: string;
    address: string;
}

type TimedGrant = BitcoinGrant & { expiresAt: number };

export const isBitcoinOrigin = (origin: string, senderUrl?: string, frameId?: number): boolean => {
    if (!senderUrl || frameId !== 0) return false;
    try {
        const sender = new URL(senderUrl);
        return sender.protocol === 'https:' && sender.origin === origin;
    } catch {
        return false;
    }
};

export const createBitcoinPermissions = (now: () => number = Date.now) => {
    const grants = new WeakMap<object, TimedGrant>();
    return {
        revoke(port: object) {
            grants.delete(port);
        },
        approve(port: object, grant: BitcoinGrant) {
            grants.set(port, { ...grant, expiresAt: now() + 300_000 });
        },
        consume(port: object, origin: string, address: string): BitcoinGrant | undefined {
            const grant = grants.get(port);
            if (!grant) return undefined;
            if (grant.expiresAt <= now()) {
                grants.delete(port);
                return undefined;
            }
            if (grant.origin !== origin || grant.address !== address) return undefined;
            grants.delete(port);
            return { origin: grant.origin, address: grant.address, accountId: grant.accountId };
        }
    };
};
