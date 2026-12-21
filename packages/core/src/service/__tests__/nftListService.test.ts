/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';

import { appendNftPage, loadNftPagesAfterFirst } from '../nftListService';

const items = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({ address: `nft-${from + i}` }));

describe('appendNftPage', () => {
    it('adds only the items the list does not have yet', () => {
        expect(appendNftPage(items(0, 2), [...items(1, 2), { address: 'nft-2' }])).toEqual(
            items(0, 3)
        );
    });

    it('returns undefined when the page adds nothing', () => {
        expect(appendNftPage(items(0, 2), items(0, 2))).toBeUndefined();
        expect(appendNftPage(items(0, 2), [])).toBeUndefined();
    });
});

describe('loadNftPagesAfterFirst', () => {
    it('makes no request when the first page is short', async () => {
        const fetchPage = vi.fn();
        const list = await loadNftPagesAfterFirst({ firstPage: items(0, 2), fetchPage, limit: 3 });
        expect(list).toEqual(items(0, 2));
        expect(fetchPage).not.toHaveBeenCalled();
    });

    it('pages by offset until a short page and reports the list after each page', async () => {
        const fetchPage = vi.fn(async (offset: number) =>
            offset === 3 ? items(3, 3) : items(6, 1)
        );
        const onList = vi.fn();
        const list = await loadNftPagesAfterFirst({
            firstPage: items(0, 3),
            fetchPage,
            onList,
            limit: 3
        });
        expect(fetchPage.mock.calls.map(([offset]) => offset)).toEqual([3, 6]);
        expect(list).toEqual(items(0, 7));
        expect(onList.mock.calls.map(([l]) => l.length)).toEqual([6, 7]);
    });

    it('stops at an empty page or a page with no new items', async () => {
        const empty = vi.fn(async () => []);
        expect(
            await loadNftPagesAfterFirst({ firstPage: items(0, 3), fetchPage: empty, limit: 3 })
        ).toEqual(items(0, 3));
        expect(empty).toHaveBeenCalledTimes(1);

        const repeated = vi.fn(async () => items(0, 3));
        expect(
            await loadNftPagesAfterFirst({ firstPage: items(0, 3), fetchPage: repeated, limit: 3 })
        ).toEqual(items(0, 3));
        expect(repeated).toHaveBeenCalledTimes(1);
    });

    it('loads no more than maxPages pages', async () => {
        const fetchPage = vi.fn(async (offset: number) => items(offset, 2));
        const list = await loadNftPagesAfterFirst({
            firstPage: items(0, 2),
            fetchPage,
            limit: 2,
            maxPages: 3
        });
        expect(fetchPage).toHaveBeenCalledTimes(2);
        expect(list).toEqual(items(0, 6));
    });

    it('keeps the reported list when a later page fails', async () => {
        const fetchPage = vi.fn(async (offset: number) => {
            if (offset === 4) throw new Error('page failed');
            return items(offset, 2);
        });
        const onList = vi.fn();
        await expect(
            loadNftPagesAfterFirst({ firstPage: items(0, 2), fetchPage, onList, limit: 2 })
        ).rejects.toThrow('page failed');
        expect(onList).toHaveBeenLastCalledWith(items(0, 4));
    });

    it('stops without reporting once cancelled', async () => {
        let cancelled = false;
        const fetchPage = vi.fn(async (offset: number) => {
            cancelled = true;
            return items(offset, 2);
        });
        const onList = vi.fn();
        const list = await loadNftPagesAfterFirst({
            firstPage: items(0, 2),
            fetchPage,
            onList,
            isCancelled: () => cancelled,
            limit: 2
        });
        expect(list).toEqual(items(0, 2));
        expect(onList).not.toHaveBeenCalled();
    });
});
