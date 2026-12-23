import { describe, expect, it } from 'vitest';
import { addBookmark, bookmarksOf, clearBookmarks, removeBookmarks, updateBookmark } from './bookmarks';

const KEY = 'recipes.bookmarks';
const JANA = '0193a5e2-7c1d-7000-8000-00000000000a';
const PETER = '0193a5e2-7c1d-7000-8000-00000000000b';
const SOUP = '0193a5e2-7c1d-7000-8000-000000000001';
const CAKE = '0193a5e2-7c1d-7000-8000-000000000002';

/** A storage like the browser's sessionStorage, empty unless given what is stored under the Bookmarks' key. */
function memoryStorage(stored?: string): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
    const items = new Map<string, string>(stored === undefined ? [] : [[KEY, stored]]);
    return {
        getItem: (key) => items.get(key) ?? null,
        setItem: (key, value) => void items.set(key, value),
        removeItem: (key) => void items.delete(key)
    };
}

describe('the Bookmarks of a browser tab', () => {
    it('are none at first', () => {
        expect(bookmarksOf(JANA, memoryStorage())).toEqual([]);
    });

    it('keep the order they were added in, each with its portions, and hold a Recipe once', () => {
        const storage = memoryStorage();

        addBookmark(JANA, SOUP, 6, storage);
        addBookmark(JANA, CAKE, null, storage);
        addBookmark(JANA, SOUP, null, storage);

        expect(bookmarksOf(JANA, storage)).toEqual([
            { id: SOUP, entered: 6, scroll: null },
            { id: CAKE, entered: null, scroll: null }
        ]);
    });

    it('remember new portions and scroll position separately', () => {
        const storage = memoryStorage();
        addBookmark(JANA, SOUP, null, storage);

        updateBookmark(JANA, SOUP, { entered: 1.5 }, storage);
        updateBookmark(JANA, SOUP, { scroll: 320.5 }, storage);

        expect(bookmarksOf(JANA, storage)).toEqual([{ id: SOUP, entered: 1.5, scroll: 320.5 }]);
    });

    it.each([null, 0, 100.5, 1.125])('keep the last valid portions when %s is entered', (entered) => {
        const storage = memoryStorage();
        addBookmark(JANA, SOUP, 6, storage);
        addBookmark(JANA, CAKE, entered, storage);

        updateBookmark(JANA, SOUP, { entered }, storage);

        expect(bookmarksOf(JANA, storage).map((bookmark) => bookmark.entered)).toEqual([6, null]);
    });

    it('remember nothing about a Recipe that is not bookmarked', () => {
        const storage = memoryStorage();

        updateBookmark(JANA, SOUP, { entered: 6, scroll: 100 }, storage);

        expect(bookmarksOf(JANA, storage)).toEqual([]);
    });

    it('forget the portions of a removed one', () => {
        const storage = memoryStorage();
        addBookmark(JANA, SOUP, 6, storage);
        addBookmark(JANA, CAKE, 2, storage);

        removeBookmarks(JANA, [SOUP], storage);
        expect(bookmarksOf(JANA, storage)).toEqual([{ id: CAKE, entered: 2, scroll: null }]);

        addBookmark(JANA, SOUP, null, storage);
        expect(bookmarksOf(JANA, storage)[1]).toEqual({ id: SOUP, entered: null, scroll: null });
    });

    it('are all gone once cleared', () => {
        const storage = memoryStorage();
        addBookmark(JANA, SOUP, 6, storage);

        clearBookmarks(storage);

        expect(bookmarksOf(JANA, storage)).toEqual([]);
    });

    it('are never shown to another User of the tab, whose first one replaces them', () => {
        const storage = memoryStorage();
        addBookmark(JANA, SOUP, 6, storage);
        expect(bookmarksOf(PETER, storage)).toEqual([]);

        addBookmark(PETER, CAKE, null, storage);

        expect(bookmarksOf(PETER, storage)).toEqual([{ id: CAKE, entered: null, scroll: null }]);
        expect(bookmarksOf(JANA, storage)).toEqual([]);
    });

    it('are none when there is no storage', () => {
        addBookmark(JANA, SOUP, 6, undefined);
        expect(bookmarksOf(JANA, undefined)).toEqual([]);
    });
});

describe('reading stored Bookmarks', () => {
    const valid = { id: SOUP, entered: 6, scroll: 100 };
    const stored = (bookmarks: unknown, userId: unknown = JANA) => JSON.stringify({ userId, bookmarks });

    it('accepts the smallest and the largest portions', () => {
        const bookmarks = [
            { ...valid, entered: 0.1 },
            { id: CAKE, entered: 100, scroll: 0 }
        ];
        expect(bookmarksOf(JANA, memoryStorage(stored(bookmarks)))).toEqual(bookmarks);
    });

    it.each([
        ['text that is not JSON', 'not json'],
        ['empty text', ''],
        ['null', 'null'],
        ['a list without its User', JSON.stringify([valid])],
        ['a User id that is not a UUID', stored([valid], 'jana')],
        ['no list', stored(undefined)],
        ['a list that is not one', stored({ 0: valid })],
        ['a Recipe id alone', stored([SOUP])],
        ['a Recipe id that is not a UUID', stored([{ ...valid, id: '42' }])],
        ['the same Recipe twice', stored([valid, valid])],
        ['missing portions', stored([{ id: SOUP, scroll: 0 }])],
        ['portions as text', stored([{ ...valid, entered: '6' }])],
        ['portions of 0', stored([{ ...valid, entered: 0 }])],
        ['negative portions', stored([{ ...valid, entered: -1 }])],
        ['portions over 100', stored([{ ...valid, entered: 100.01 }])],
        ['portions with three decimals', stored([{ ...valid, entered: 1.125 }])],
        ['a missing scroll position', stored([{ id: SOUP, entered: 6 }])],
        ['a negative scroll position', stored([{ ...valid, scroll: -1 }])],
        ['a scroll position as text', stored([{ ...valid, scroll: '100' }])],
        ['one malformed Bookmark among valid ones', stored([valid, { id: CAKE }])]
    ])('counts %s as no Bookmarks', (_, value) => {
        expect(bookmarksOf(JANA, memoryStorage(value))).toEqual([]);
    });
});
