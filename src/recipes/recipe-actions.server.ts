// What the Recipes server functions run: each resolves the session, calls the Recipes service, and turns a refused
// operation into an error code that the page translates.
import { toResult, type ActionResult } from '../action-result';
import type { SessionUser } from '../auth/auth.types';
import { requireSessionUser } from '../auth/session-cookie.server';
import { wallClockNow } from '../wall-clock';
import { picturesService } from './pictures.server';
import { isRecipeError, RecipeError, RecipeErrorCode, type IngredientPosition } from './recipes.errors';
import type { RecipeSearch } from './recipe-search.schema';
import type { RecipeInput, RelatedRecipeSearch } from './recipes.schema';
import { recipesService } from './recipes.server';

/** The outcome of an action on a Recipe: its value, or why it was refused and, when about one Ingredient, which one. */
export type RecipeResult<T> = ActionResult<T, RecipeErrorCode, IngredientPosition>;

/** Runs `act` for the logged-in User. Without a session the request is refused. */
function run<T>(act: (actor: SessionUser) => Promise<T>): Promise<RecipeResult<T>> {
    return toResult(
        isRecipeError,
        async () => act(await requireSessionUser(() => new RecipeError(RecipeErrorCode.FORBIDDEN))),
        (refusal) => refusal.ingredient
    );
}

export const recipeActions = {
    search: (search: RecipeSearch) => run(() => recipesService.search(search)),
    filterOptions: () => run(() => recipesService.filterOptions()),
    get: ({ id }: { id: string }) => run(() => recipesService.get(id)),
    formOptions: () => run((actor) => recipesService.formOptions(actor)),
    relatedOptions: (search: RelatedRecipeSearch) => run((actor) => recipesService.relatedOptions(actor, search)),
    relatedName: ({ id }: { id: string }) => run((actor) => recipesService.relatedName(actor, id)),
    create: (input: RecipeInput) => run((actor) => recipesService.create(actor, input, wallClockNow())),
    forEdit: ({ id }: { id: string }) => run((actor) => recipesService.forEdit(actor, id)),
    update: ({ id, ...input }: RecipeInput & { id: string }) => run((actor) => recipesService.update(actor, id, input, wallClockNow())),
    remove: ({ id }: { id: string }) => run((actor) => recipesService.remove(actor, id)),
    uploadPicture: ({ picture }: { picture: File }) => run((actor) => picturesService.upload(actor, picture, wallClockNow()))
};
