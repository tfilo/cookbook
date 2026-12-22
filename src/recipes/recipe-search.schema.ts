// What Recepty is showing: the search text, the Category and Tags it is filtered by, its sort and page. It lives in the
// address, so this schema reads it from there and the server function checks it again. A value that is unknown or
// malformed is not an error: it falls back to its default, so an old or edited link still opens the list.
import { z } from 'zod';

/** How many Recipes one page of Recepty shows: four full rows of four cards on a desktop. */
export const RECIPES_PAGE_SIZE = 16;
/** The longest search text. */
export const SEARCH_TEXT_MAX_LENGTH = 100;
/** The most Tags Recepty can be filtered by at once. */
export const SEARCH_TAGS_MAX = 50;
/** The last page the address may name. */
const PAGE_MAX = 10_000;

/** What Recepty can be sorted by: the name, the time each Recipe was added, or the time it was last changed. */
export const RECIPE_SORTS = ['name', 'created', 'updated'] as const;
export type RecipeSort = (typeof RECIPE_SORTS)[number];
export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/** Recepty with no search or filter: every Recipe, the last changed first, on page 1. */
export const DEFAULT_RECIPE_SEARCH: Readonly<{
    q: string;
    category: string;
    tags: string[];
    sort: RecipeSort;
    order: SortOrder;
    page: number;
}> = { q: '', category: '', tags: [], sort: 'updated', order: 'desc', page: 1 };

// Each value is optional in the address (default) and falls back to its default when it is not valid (catch).
const { q, category, tags, sort, order, page } = DEFAULT_RECIPE_SEARCH;

export const recipeSearchSchema = z.object({
    /** Matched against a Recipe's name and short description. Empty matches every Recipe. */
    q: z.string().trim().max(SEARCH_TEXT_MAX_LENGTH).default(q).catch(q),
    /** The id of the Category; empty for every Category. */
    category: z.uuid().or(z.literal('')).default(category).catch(category),
    /** The ids of Tags a Recipe must all have. */
    tags: z
        .array(z.uuid())
        .max(SEARCH_TAGS_MAX)
        .transform((ids) => [...new Set(ids)])
        .default(tags)
        .catch(tags),
    sort: z.enum(RECIPE_SORTS).default(sort).catch(sort),
    order: z.enum(SORT_ORDERS).default(order).catch(order),
    page: z.number().int().min(1).max(PAGE_MAX).default(page).catch(page)
});

export type RecipeSearch = z.output<typeof recipeSearchSchema>;

/** The Categories and Tags that exist, as `withKnownChoices` needs them. */
type Choices = Readonly<Record<'categories' | 'tags', { id: string }[]>>;

/** How many pages `total` matching Recipes fill; at least 1, which an empty list shows. */
export const pageCount = (total: number) => Math.max(1, Math.ceil(total / RECIPES_PAGE_SIZE));

/**
 * `search` on the last page `total` matching Recipes fill, when it names a page past it, as a link made before Recipes
 * were deleted, or by hand, can; `search` itself otherwise.
 */
export function withinPages(search: RecipeSearch, total: number): RecipeSearch {
    const last = pageCount(total);
    return search.page > last ? { ...search, page: last } : search;
}

/** Whether `search` neither searches nor filters, so it matches every Recipe, whatever its sort and page. */
export const hasNoFilters = ({ q, category, tags }: RecipeSearch) => q === '' && category === '' && tags.length === 0;

/**
 * `search` without a Category or Tags deleted since its link was made, starting again on page 1; `search` itself when
 * it names none.
 */
export function withKnownChoices(search: RecipeSearch, { categories, tags }: Choices): RecipeSearch {
    const known = (items: { id: string }[], id: string) => items.some((item) => item.id === id);
    const category = search.category === '' || known(categories, search.category) ? search.category : '';
    const knownTags = search.tags.filter((id) => known(tags, id));
    if (category === search.category && knownTags.length === search.tags.length) {
        return search;
    }
    return { ...search, category, tags: knownTags, page: 1 };
}
