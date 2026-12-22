// What the Recipe page shows once for the main Recipe and its Related recipes together.
import type { RecipeContent } from './recipes.server';
import { isScalable } from './recipe-scale';

/** The main Recipe with its Related recipes. */
type PageRecipe = RecipeContent & { related: RecipeContent[] };

/** A Picture in the page's gallery: its id, and the Recipe it is of with its number among that Recipe's Pictures, from 1. */
export type GalleryPicture = { id: string; recipeName: string; number: number };

/** Every Recipe the page shows in full: the main Recipe first, then each Related recipe in order. */
function shownRecipes(recipe: PageRecipe): RecipeContent[] {
    return [recipe, ...recipe.related];
}

/** All Pictures on the page, in one gallery: the main Recipe's first, then each Related recipe's in order. */
export function pageGallery(recipe: PageRecipe): GalleryPicture[] {
    return shownRecipes(recipe).flatMap(({ name, pictures }) => pictures.map((id, index) => ({ id, recipeName: name, number: index + 1 })));
}

/** All Sources on the page, merged: the main Recipe's first, then each Related recipe's, each text once. */
export function pageSources(recipe: PageRecipe): string[] {
    return [...new Set(shownRecipes(recipe).flatMap((shown) => shown.sources))];
}

/** Whether the page has anything to scale: an Ingredient with a quantity in the main Recipe or a Related recipe. */
export function isPageScalable(recipe: PageRecipe): boolean {
    return shownRecipes(recipe).some((shown) => isScalable(shown.sections));
}
