import { describe, expect, it } from 'vitest';
import { DEFAULT_RECIPE_SEARCH, type RecipeSearch } from './recipe-search.schema';
import { lastRecipesSearch, rememberRecipesSearch } from './recipes-return';

const CATEGORY_ID = '0193a5e2-7c1d-7000-8000-000000000001';

/** A storage like the browser's sessionStorage, empty. */
function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
    const items = new Map<string, string>();
    return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
}

describe('lastRecipesSearch', () => {
    it('gives the default list when none was remembered', () => {
        expect(lastRecipesSearch(memoryStorage())).toEqual(DEFAULT_RECIPE_SEARCH);
    });

    it('gives the search last remembered, with its sort, direction and page', () => {
        const storage = memoryStorage();
        const search: RecipeSearch = { q: 'kapusta', category: CATEGORY_ID, tags: [], sort: 'name', order: 'asc', page: 3 };

        rememberRecipesSearch(search, storage);
        rememberRecipesSearch({ ...search, page: 2 }, storage);

        expect(lastRecipesSearch(storage)).toEqual({ ...search, page: 2 });
    });

    it.each([['not json'], ['{"sort":"author","page":0}'], ['42'], ['null']])(
        'falls back to the default for the malformed value %s',
        (value) => {
            const storage = memoryStorage();
            storage.setItem('recipes.lastSearch', value);

            expect(lastRecipesSearch(storage)).toEqual(DEFAULT_RECIPE_SEARCH);
        }
    );

    it('gives the default list when there is no storage', () => {
        rememberRecipesSearch(DEFAULT_RECIPE_SEARCH, undefined);
        expect(lastRecipesSearch(undefined)).toEqual(DEFAULT_RECIPE_SEARCH);
    });
});
