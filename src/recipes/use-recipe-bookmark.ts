import { useRouteContext } from '@tanstack/react-router';
import { addBookmark, bookmarksOf, removeBookmarks, updateBookmark, useBookmarks } from './bookmarks';

/**
 * The Bookmark of the Recipe whose page is open: whether there is one, adding and removing it, and the portions it
 * remembers. Its scroll position is kept by BookmarkCircles.
 */
export function useRecipeBookmark(recipeId: string) {
    const userId = useRouteContext({ from: '/_authenticated', select: (context) => context.user.id });
    const bookmarked = useBookmarks(userId).some((bookmark) => bookmark.id === recipeId);

    return {
        bookmarked,
        remembered: () => bookmarksOf(userId).find((bookmark) => bookmark.id === recipeId)?.entered ?? null,
        rememberEntry: (entered: number | null) => updateBookmark(userId, recipeId, { entered }),
        add: (entered: number | null) => addBookmark(userId, recipeId, entered),
        remove: () => removeBookmarks(userId, [recipeId])
    };
}
