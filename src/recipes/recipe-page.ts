// What the Recipe page shows once for the main Recipe and its Related recipes together.
import type { RecipeContent } from './recipes.server';

/** The main Recipe and its Related recipes, in the order the page shows them. */
type PageRecipes = RecipeContent & { related: RecipeContent[] };

/** All Pictures on the page, in one gallery: the main Recipe's first, then each Related recipe's in order. */
export function pageGallery(recipe: PageRecipes): string[] {
    return [recipe, ...recipe.related].flatMap((shown) => shown.pictures);
}

/** All Sources on the page, merged: the main Recipe's first, then each Related recipe's, each text once. */
export function pageSources(recipe: PageRecipes): string[] {
    return [...new Set([recipe, ...recipe.related].flatMap((shown) => shown.sources))];
}
