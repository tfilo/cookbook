import { RecipeErrorCode } from './recipes.errors';
import { recipeIdSchema } from './recipes.schema';

/**
 * Loads what a page shows for the Recipe whose id is in the address. An address that names no Recipe is answered like
 * a deleted one, without asking the server.
 */
export function loadForRecipeId<T>(recipeId: string, load: (id: string) => Promise<T>): Promise<T> | { ok: false; error: 'NOT_FOUND' } {
    return recipeIdSchema.safeParse({ id: recipeId }).success ? load(recipeId) : ({ ok: false, error: RecipeErrorCode.NOT_FOUND } as const);
}
