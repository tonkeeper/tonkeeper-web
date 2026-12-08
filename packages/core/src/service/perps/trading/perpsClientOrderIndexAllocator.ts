import { AppKey } from '../../../Keys';
import type { IStorage } from '../../../Storage';
import { nextClientOrderIndices } from './perpsClientOrderIndices';
import type {
    PerpsClientOrderIndexAllocator,
    PerpsClientOrderIndices
} from './perpsClientOrderIndices';
import { perpsExclusive } from './perpsExclusive';
import { LighterConstants } from './perpsPlannerRules';

const inRange = (value: bigint | undefined): bigint | undefined =>
    value !== undefined &&
    value >= LighterConstants.MinClientOrderIndex &&
    value < LighterConstants.MaxClientOrderIndex
        ? value
        : undefined;

/**
 * Keeps the last reserved index in app storage, as a decimal string because
 * storage holds JSON. Reservations run one at a time, and each is written
 * before it is returned, so no index is handed out twice across restarts
 * or between two tabs that share the storage.
 */
export class PerpsStorageClientOrderIndexAllocator implements PerpsClientOrderIndexAllocator {
    private last: bigint | undefined;

    constructor(private readonly storage: IStorage) {}

    reserve(nowUnixMs: bigint): Promise<PerpsClientOrderIndices> {
        return perpsExclusive(AppKey.PERPS_CLIENT_ORDER_INDEX, () => this.reserveNow(nowUnixMs));
    }

    private async reserveNow(nowUnixMs: bigint): Promise<PerpsClientOrderIndices> {
        const persisted = await this.read();
        const known = inRange(this.last);
        const previous =
            known !== undefined && (persisted === undefined || known > persisted)
                ? known
                : persisted;
        const { indices, last } = nextClientOrderIndices(previous, nowUnixMs);
        await this.storage.set(AppKey.PERPS_CLIENT_ORDER_INDEX, last.toString());
        this.last = last;
        return indices;
    }

    private async read(): Promise<bigint | undefined> {
        try {
            const stored = await this.storage.get<string>(AppKey.PERPS_CLIENT_ORDER_INDEX);
            return stored ? inRange(BigInt(stored)) : undefined;
        } catch {
            return undefined;
        }
    }
}
