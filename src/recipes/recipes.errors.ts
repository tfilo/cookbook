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
    TAG_NOT_FOUND: 'TAG_NOT_FOUND',
    /** The Unit chosen for an Ingredient was deleted meanwhile. */
    UNIT_NOT_FOUND: 'UNIT_NOT_FOUND',
    /** An Ingredient has no quantity, but its Unit requires one. */
    QUANTITY_REQUIRED: 'QUANTITY_REQUIRED'
} as const;

export type RecipeErrorCode = (typeof RecipeErrorCode)[keyof typeof RecipeErrorCode];

/** Which Ingredient a refusal is about: the positions of its Section in the Recipe and of it in the Section, from 0. */
export type IngredientPosition = { section: number; ingredient: number };

/** A typed domain error thrown by the Recipes services. A refusal about one Ingredient says which one. */
export class RecipeError extends DomainError<RecipeErrorCode> {
    readonly ingredient?: IngredientPosition;

    constructor(code: RecipeErrorCode, ingredient?: IngredientPosition) {
        super(code);
        this.ingredient = ingredient;
    }
}

export function isRecipeError(error: unknown): error is RecipeError {
    return error instanceof RecipeError;
}

/** The translation key of a refused or failed action on a Recipe. */
export const recipeErrorKey = errorKeyFor<RecipeErrorCode>('recipes');
