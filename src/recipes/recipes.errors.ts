import { DomainError } from '../domain-error';
import { errorKeyFor } from '../error-key';

/** Why an operation on a Recipe was refused. Each code has a Slovak message under `recipes.errors` in the translations. */
export const RecipeErrorCode = {
    /** The acting User may not do this, such as a Viewer adding a Recipe. */
    FORBIDDEN: 'FORBIDDEN',
    /** The Recipe does not exist, or was deleted meanwhile. */
    NOT_FOUND: 'NOT_FOUND',
    /** The chosen Category was deleted meanwhile. */
    CATEGORY_NOT_FOUND: 'CATEGORY_NOT_FOUND',
    /** A chosen Tag was deleted meanwhile. */
    TAG_NOT_FOUND: 'TAG_NOT_FOUND'
} as const;

export type RecipeErrorCode = (typeof RecipeErrorCode)[keyof typeof RecipeErrorCode];

/** A typed domain error thrown by the Recipes services. */
export class RecipeError extends DomainError<RecipeErrorCode> {}

export function isRecipeError(error: unknown): error is RecipeError {
    return error instanceof RecipeError;
}

/** The translation key of a refused or failed action on a Recipe. */
export const recipeErrorKey = errorKeyFor<RecipeErrorCode>('recipes');
