import { XMarkIcon } from '@heroicons/react/16/solid';
import { useMatch, useRouter, useRouterState } from '@tanstack/react-router';
import { Button } from '@tfilo/tope-ui';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { runAction } from '../run-action';
import { bookmarksOf, clearBookmarks, removeBookmarks, updateBookmark, useBookmarks } from './bookmarks';
import { pictureUrl } from './pictures.schema';
import { recipeCoversFn } from './recipes.functions';
import type { RecipeCover } from './recipes.server';

/** Half transparent, so the page shows through, until pointed at or focused with the keyboard. */
const FADED = 'opacity-50 hover:opacity-100 focus-visible:opacity-100';

/**
 * The User's Bookmarks as circles in the bottom right corner of Recepty and the Recipe page, each opening its Recipe, and
 * a button that removes them all. Beneath them the page gets extra space, so its end can be scrolled clear of them. The
 * page of a bookmarked Recipe opens scrolled to where the User left it.
 */
export function BookmarkCircles({ userId }: Readonly<{ userId: string }>) {
    const { t } = useTranslation();
    const router = useRouter();
    const onRecepty = useMatch({ from: '/_authenticated/', shouldThrow: false, select: () => true }) ?? false;
    const onRecipe = useMatch({ from: '/_authenticated/recipes/$recipeId', shouldThrow: false, select: () => true }) ?? false;
    // The open Recipe; none when it could not be loaded.
    const openId = useMatch({
        from: '/_authenticated/recipes/$recipeId',
        shouldThrow: false,
        select: ({ loaderData }) => (loaderData?.ok ? loaderData.value.id : undefined)
    });
    const bookmarks = useBookmarks(userId);
    const shown = (onRecepty || onRecipe) && bookmarks.length > 0;
    const covers = useCovers(
        userId,
        bookmarks.map((bookmark) => bookmark.id),
        shown
    );

    useRememberedScroll(userId, shown ? openId : undefined);

    if (!shown) {
        return null;
    }
    return (
        <>
            {/* As high as the circles with the space around them and the row's scrollbar. */}
            <div className='h-[104px] print:hidden' />
            <nav
                aria-label={t('recipes.bookmarks.title')}
                data-testid='bookmarks'
                // Above the page's own raised parts, beneath its loader; modals and toasts are above everything.
                className='fixed right-lg bottom-lg z-10 flex max-w-[calc(100%-24px)] items-center gap-sm print:hidden'
            >
                {/* The padding keeps the focus outline from being cut off. */}
                <div
                    data-testid='bookmarks-row'
                    className='flex min-w-none gap-md overflow-x-auto p-sm'
                >
                    {bookmarks.map(({ id }) => {
                        const cover = covers.get(id);
                        // Not loaded yet.
                        if (cover === undefined) {
                            return null;
                        }
                        return (
                            <BookmarkCircle
                                key={id}
                                cover={cover}
                                current={id === openId}
                                onOpen={() =>
                                    // Switching between Recipes takes one step in the history, however many times.
                                    router.navigate({ to: '/recipes/$recipeId', params: { recipeId: id }, replace: onRecipe })
                                }
                            />
                        );
                    })}
                </div>
                <Button
                    data-testid='bookmarks-remove-all'
                    variant='danger'
                    icon={XMarkIcon}
                    showChildren={false}
                    additionalClassName={`min-h-[32px] min-w-[32px] shrink-0 rounded-full! ${FADED}`}
                    onClick={() => clearBookmarks()}
                >
                    {t('recipes.bookmarks.removeAll')}
                </Button>
            </nav>
        </>
    );
}

/** One Bookmark: its Recipe's cover, or the first letter of its name when it has none. `current` when it is open. */
function BookmarkCircle({ cover, current, onOpen }: Readonly<{ cover: RecipeCover; current: boolean; onOpen: () => void }>) {
    return (
        <button
            type='button'
            data-testid={`bookmark-${cover.id}`}
            title={cover.name}
            aria-label={cover.name}
            aria-current={current ? 'page' : undefined}
            onClick={current ? undefined : onOpen}
            className={`flex size-[64px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-headline-4 text-white ${
                current ? '' : `cursor-pointer ${FADED}`
            }`}
        >
            {cover.coverId === null ? (
                Array.from(cover.name)[0]
            ) : (
                <img
                    src={pictureUrl(cover.coverId, 'small')}
                    alt=''
                    className='size-full object-cover'
                />
            )}
        </button>
    );
}

/**
 * Scrolls the page of the open Recipe `openId`, when it is bookmarked, to where the User left it, and remembers where
 * they leave it. Give it undefined while the circles are not shown: the page can be scrolled to its very end only
 * together with the space beneath them, which a reloaded page gets once it has hydrated.
 */
function useRememberedScroll(userId: string, openId: string | undefined) {
    const router = useRouter();

    useLayoutEffect(() => {
        const scroll = bookmarksOf(userId).find((bookmark) => bookmark.id === openId)?.scroll ?? null;
        if (scroll === null) {
            return;
        }
        // In the next frame: right after this the router scrolls the page it opened, to the top or to where this step in
        // the history was.
        const frame = requestAnimationFrame(() => window.scrollTo(0, scroll));
        return () => cancelAnimationFrame(frame);
    }, [userId, openId]);

    useEffect(() => {
        if (openId === undefined) {
            return;
        }
        const remember = () => updateBookmark(userId, openId, { scroll: window.scrollY });
        // The page is still shown, and scrolled, when the router starts to load the next one.
        const unsubscribe = router.subscribe('onBeforeLoad', ({ fromLocation, pathChanged }) => {
            if (fromLocation && pathChanged) {
                remember();
            }
        });
        // A reload, or leaving the app.
        window.addEventListener('pagehide', remember);
        return () => {
            unsubscribe();
            window.removeEventListener('pagehide', remember);
        };
    }, [router, userId, openId]);
}

/**
 * The names and covers of the bookmarked Recipes `ids`, by id. While `enabled`, they are loaded again after each
 * navigation and each change of `ids`, and the Bookmark of a Recipe that no longer exists is removed. A failed load
 * changes nothing and is not announced: the User did not ask for it.
 */
function useCovers(userId: string, ids: string[], enabled: boolean): ReadonlyMap<string, RecipeCover> {
    const [covers, setCovers] = useState<ReadonlyMap<string, RecipeCover>>(new Map());
    // Every step in the history has its own key, also when it leads to the same address.
    const visit = useRouterState({ select: ({ resolvedLocation }) => resolvedLocation?.state.__TSR_key ?? resolvedLocation?.href });
    // As text, so the effect runs only when the ids themselves change.
    const idList = ids.join(',');

    useEffect(() => {
        if (!enabled) {
            return;
        }
        let outdated = false;
        const load = async () => {
            const asked = idList.split(',');
            const result = await runAction(() => recipeCoversFn({ data: { ids: asked } }));
            if (outdated || !result.ok) {
                return;
            }
            const loaded = new Map(result.value.map((cover) => [cover.id, cover]));
            setCovers(loaded);
            removeBookmarks(
                userId,
                asked.filter((id) => !loaded.has(id))
            );
        };
        void load();
        return () => {
            outdated = true;
        };
    }, [userId, idList, enabled, visit]);

    return covers;
}
