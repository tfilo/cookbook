// What the Recipes server functions run: each resolves the session, calls the Recipes service, and turns a refused
// operation into an error code that the page translates.
import { toResult, type ActionResult } from '../action-result';
import type { SessionUser } from '../auth/auth.types';
import { requireSessionUser } from '../auth/session-cookie.server';
import { wallClockNow } from '../wall-clock';
import { isRecipeError, RecipeError, RecipeErrorCode } from './recipes.errors';
import type { RecipeInput } from './recipes.schema';
import { recipesService } from './recipes.server';

/** The outcome of an action on a Recipe: its value, or why it was refused. */
export type RecipeResult<T> = ActionResult<T, RecipeErrorCode>;

/** Runs `act` for the logged-in User. Without a session the request is refused. */
function run<T>(act: (actor: SessionUser) => Promise<T>): Promise<RecipeResult<T>> {
    return toResult(isRecipeError, async () => act(await requireSessionUser(() => new RecipeError(RecipeErrorCode.FORBIDDEN))));
}

export const recipeActions = {
    list: () => run(() => recipesService.list()),
    get: ({ id }: { id: string }) => run(() => recipesService.get(id)),
    formOptions: () => run((actor) => recipesService.formOptions(actor)),
    create: (input: RecipeInput) => run((actor) => recipesService.create(actor, input, wallClockNow()))
};
