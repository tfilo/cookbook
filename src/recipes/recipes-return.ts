// Where "back to Recepty" leads: the list as the User last saw it, with its search, filters, sort and page. It is kept
// for the browser tab (sessionStorage), so leaving a Recipe's page, or deleting the Recipe, returns to that list. The
// server has no such storage, and there the default list is used.
import { useRouter } from '@tanstack/react-router';
import { DEFAULT_RECIPE_SEARCH, recipeSearchSchema, type RecipeSearch } from './recipe-search.schema';

const KEY = 'recipes.lastSearch';

type SearchStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** The browser tab's sessionStorage; none on the server. */
const tabStorage = (): SearchStorage | undefined => (typeof window === 'undefined' ? undefined : window.sessionStorage);

/** Remembers `search` as the list Recepty shows, to return to it later. */
export function rememberRecipesSearch(search: RecipeSearch, storage = tabStorage()): void {
    storage?.setItem(KEY, JSON.stringify(search));
}

/** The list Recepty showed last, checked like an address: anything not valid falls back to its default. */
export function lastRecipesSearch(storage = tabStorage()): RecipeSearch {
    try {
        return recipeSearchSchema.parse(JSON.parse(storage?.getItem(KEY) ?? 'null'));
    } catch {
        return DEFAULT_RECIPE_SEARCH;
    }
}

/** Opens Recepty as the User last left it: what back, cancel and delete on a Recipe's pages lead to. */
export function useBackToRecipes(): () => Promise<void> {
    const router = useRouter();
    return () => router.navigate({ to: '/', search: lastRecipesSearch() });
}
