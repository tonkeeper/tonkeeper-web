import { AccountsApi, Configuration, NftItem } from '../tonApiV2';

/** The most items tonapi returns in one page of an account's NFTs. */
export const NFT_PAGE_LIMIT = 1000;

/** The most pages the wallet list loads. */
export const NFT_MAX_PAGES = 10;

export const fetchAccountNftPage = async (
    api: Configuration,
    accountId: string,
    offset: number
): Promise<NftItem[]> => {
    const { nftItems } = await new AccountsApi(api).getAccountNftItems({
        accountId,
        offset,
        limit: NFT_PAGE_LIMIT,
        indirectOwnership: true
    });
    return nftItems;
};

/** The list with the page's new items added, or `undefined` when the page adds nothing. */
export const appendNftPage = <T extends Pick<NftItem, 'address'>>(
    list: T[],
    page: T[]
): T[] | undefined => {
    const known = new Set(list.map(item => item.address));
    const added = page.filter(item => {
        if (known.has(item.address)) return false;
        known.add(item.address);
        return true;
    });
    return added.length > 0 ? list.concat(added) : undefined;
};

/**
 * Loads the pages after the first one, one at a time, and reports the whole
 * list after each page that adds items. Stops at a short or empty page, at a
 * page with no new items, at `maxPages`, or when `isCancelled` says so. A
 * failed page rejects; the list reported before it stays valid.
 */
export const loadNftPagesAfterFirst = async <T extends Pick<NftItem, 'address'>>({
    firstPage,
    fetchPage,
    onList,
    isCancelled = () => false,
    limit = NFT_PAGE_LIMIT,
    maxPages = NFT_MAX_PAGES
}: {
    firstPage: T[];
    fetchPage: (offset: number) => Promise<T[]>;
    onList?: (list: T[]) => void;
    isCancelled?: () => boolean;
    limit?: number;
    maxPages?: number;
}): Promise<T[]> => {
    let list = firstPage;
    let lastPageSize = firstPage.length;
    for (let page = 1; page < maxPages && lastPageSize >= limit; page++) {
        if (isCancelled()) return list;
        const items = await fetchPage(page * limit);
        if (isCancelled()) return list;
        const next = appendNftPage(list, items);
        if (!next) return list;
        list = next;
        lastPageSize = items.length;
        onList?.(list);
    }
    return list;
};
