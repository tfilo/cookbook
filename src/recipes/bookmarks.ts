// Bookmarks: the Recipes a User keeps at hand while cooking, with the portions and the scroll position each was left
// with. They are kept for the browser tab (sessionStorage), so they survive a reload and end with the tab. The server
// has no such storage, and there a User has none.
import { useMemo, useSyncExternalStore } from 'react';
import { z } from 'zod';
import { tabStorage } from '../tab-storage';
import { isScaleEntry } from './recipe-scale';

const KEY = 'recipes.bookmarks';

const bookmarkSchema = z.object({
    /** The Recipe's id. */
    id: z.uuid(),
    /** The portions, or the multiplier, last entered; null when none were. */
    entered: z.number().refine(isScaleEntry).nullable(),
    /** How far down its page was scrolled when the User left it, in pixels; null when they have not left it yet. */
    scroll: z.number().min(0).nullable()
});

export type Bookmark = z.output<typeof bookmarkSchema>;

/** The Bookmarks in the order they were added, and whose they are: another User may log in to the same tab. */
const storedSchema = z.object({
    userId: z.uuid(),
    bookmarks: z.array(bookmarkSchema).refine((bookmarks) => new Set(bookmarks.map(({ id }) => id)).size === bookmarks.length)
});

type BookmarkStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Called after every change, so the page shows the Bookmarks as they are. */
const listeners = new Set<() => void>();

/** The Bookmarks of the User `userId` in the stored `text`: none when it is malformed or another User's. */
function parseBookmarks(text: string | null, userId: string): Bookmark[] {
    try {
        const stored = storedSchema.parse(JSON.parse(text ?? 'null'));
        return stored.userId === userId ? stored.bookmarks : [];
    } catch {
        return [];
    }
}

function store(userId: string, bookmarks: Bookmark[], storage: BookmarkStorage | undefined) {
    storage?.setItem(KEY, JSON.stringify({ userId, bookmarks }));
    listeners.forEach((listener) => listener());
}

/** The Bookmarks of the User `userId`, in the order they were added. */
export function bookmarksOf(userId: string, storage: BookmarkStorage | undefined = tabStorage()): Bookmark[] {
    return parseBookmarks(storage?.getItem(KEY) ?? null, userId);
}

/** Bookmarks the Recipe `id` with the portions already entered on its page. One bookmarked already stays as it is. */
export function addBookmark(userId: string, id: string, entered: number | null, storage: BookmarkStorage | undefined = tabStorage()): void {
    const bookmarks = bookmarksOf(userId, storage);
    if (!bookmarks.some((bookmark) => bookmark.id === id)) {
        store(userId, [...bookmarks, { id, entered: isScaleEntry(entered) ? entered : null, scroll: null }], storage);
    }
}

/**
 * Remembers the portions entered on the page of the Recipe `id`, or its scroll position, when it is bookmarked. Portions
 * the quantities cannot be scaled by are not remembered: the last valid ones stay.
 */
export function updateBookmark(
    userId: string,
    id: string,
    { entered, scroll }: { entered?: number | null; scroll?: number },
    storage: BookmarkStorage | undefined = tabStorage()
): void {
    const bookmarks = bookmarksOf(userId, storage);
    if (!bookmarks.some((bookmark) => bookmark.id === id)) {
        return;
    }
    const change = {
        ...(entered !== undefined && isScaleEntry(entered) && { entered }),
        // Safari reports a negative position while the page bounces at its top.
        ...(scroll !== undefined && { scroll: Math.max(scroll, 0) })
    };
    store(
        userId,
        bookmarks.map((bookmark) => (bookmark.id === id ? { ...bookmark, ...change } : bookmark)),
        storage
    );
}

/** Removes the Bookmarks of the Recipes `ids`, with what they remember. */
export function removeBookmarks(userId: string, ids: readonly string[], storage: BookmarkStorage | undefined = tabStorage()): void {
    const bookmarks = bookmarksOf(userId, storage);
    const kept = bookmarks.filter((bookmark) => !ids.includes(bookmark.id));
    if (kept.length < bookmarks.length) {
        store(userId, kept, storage);
    }
}

/** Removes all Bookmarks in the tab, whoever's they are. */
export function clearBookmarks(storage: BookmarkStorage | undefined = tabStorage()): void {
    storage?.removeItem(KEY);
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** The Bookmarks of the User `userId`, kept up to date. None on the server and until the page has hydrated. */
export function useBookmarks(userId: string): Bookmark[] {
    const text = useSyncExternalStore(
        subscribe,
        () => tabStorage()?.getItem(KEY) ?? null,
        () => null
    );
    return useMemo(() => parseBookmarks(text, userId), [text, userId]);
}
