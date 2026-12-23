// Server functions for Recepty and the Recipe pages. Each one resolves the session, calls the Recipes service, and turns
// a refused operation into an error code that the page translates. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { runForActor, type ActionResult } from '../action-result';
import type { SessionUser } from '../auth/auth.types';
import { wallClockNow } from '../wall-clock';
import { pictureRotationSchema } from './pictures.schema';
import { picturesService } from './pictures.server';
import { recipeSearchSchema } from './recipe-search.schema';
import { isRecipeError, RecipeError, RecipeErrorCode, type IngredientPosition } from './recipes.errors';
import { recipeFormSchema, recipeIdSchema, recipeIdsSchema, recipeUpdateSchema, relatedRecipeSearchSchema } from './recipes.schema';
import { recipesService } from './recipes.server';

/** The outcome of an action on a Recipe: its value, or why it was refused and, when about one Ingredient, which one. */
export type RecipeResult<T> = ActionResult<T, RecipeErrorCode, IngredientPosition>;

/** Runs `act` for the logged-in User. Without a session the request is refused. */
const run = <T>(act: (actor: SessionUser) => Promise<T>): Promise<RecipeResult<T>> =>
    runForActor(
        isRecipeError,
        () => new RecipeError(RecipeErrorCode.UNAUTHENTICATED),
        act,
        (refusal) => refusal.ingredient
    );

/** One page of Recepty, searched, filtered and sorted. */
export const searchRecipesFn = createServerFn({ method: 'GET' })
    .validator(recipeSearchSchema)
    .handler(({ data }) => run(() => recipesService.search(data)));

/** The Categories and Tags Recepty can be filtered by. */
export const recipeFilterOptionsFn = createServerFn({ method: 'GET' }).handler(() => run(() => recipesService.filterOptions()));

export const getRecipeFn = createServerFn({ method: 'GET' })
    .validator(recipeIdSchema)
    .handler(({ data }) => run(() => recipesService.get(data.id)));

/**
 * The names and covers of the bookmarked Recipes, without those that no longer exist. A POST although it only reads: any
 * number of ids fits in its body, while an address has a limit.
 */
export const recipeCoversFn = createServerFn({ method: 'POST' })
    .validator(recipeIdsSchema)
    .handler(({ data }) => run(() => recipesService.covers(data.ids)));

export const recipeFormOptionsFn = createServerFn({ method: 'GET' }).handler(() => run((actor) => recipesService.formOptions(actor)));

/** One page of the Recipes the Related recipes autocomplete offers. */
export const searchRelatedRecipesFn = createServerFn({ method: 'GET' })
    .validator(relatedRecipeSearchSchema)
    .handler(({ data }) => run((actor) => recipesService.relatedOptions(actor, data)));

/** The name of a Recipe picked as a Related recipe, or null once it was deleted. */
export const relatedRecipeNameFn = createServerFn({ method: 'GET' })
    .validator(recipeIdSchema)
    .handler(({ data }) => run((actor) => recipesService.relatedName(actor, data.id)));

export const createRecipeFn = createServerFn({ method: 'POST' })
    .validator(recipeFormSchema)
    .handler(({ data }) => run((actor) => recipesService.create(actor, data, wallClockNow())));

/** A Recipe's values for the form that changes it. */
export const getRecipeForEditFn = createServerFn({ method: 'GET' })
    .validator(recipeIdSchema)
    .handler(({ data }) => run((actor) => recipesService.forEdit(actor, data.id)));

export const updateRecipeFn = createServerFn({ method: 'POST' })
    .validator(recipeUpdateSchema)
    .handler(({ data: { id, ...input } }) => run((actor) => recipesService.update(actor, id, input, wallClockNow())));

/** Makes a turned copy of a Picture, for the Recipe form to name instead of it. */
export const rotatePictureFn = createServerFn({ method: 'POST' })
    .validator(pictureRotationSchema)
    .handler(({ data }) => run((actor) => picturesService.rotate(actor, data.pictureId, data.degrees, wallClockNow())));

export const deleteRecipeFn = createServerFn({ method: 'POST' })
    .validator(recipeIdSchema)
    .handler(({ data }) => run((actor) => recipesService.remove(actor, data.id)));
