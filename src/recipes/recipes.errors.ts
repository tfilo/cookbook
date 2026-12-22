import { DomainError } from '../domain-error';
import { errorKeyFor } from '../error-key';

/** Why an operation on a Recipe was refused. Each code has a Slovak message under `recipes.errors` in the translations. */
export const RecipeErrorCode = {
    /** The request has no session of an Active User. */
    UNAUTHENTICATED: 'UNAUTHENTICATED',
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
    QUANTITY_REQUIRED: 'QUANTITY_REQUIRED',
    /** A chosen Related recipe was deleted meanwhile. */
    RELATED_RECIPE_NOT_FOUND: 'RELATED_RECIPE_NOT_FOUND',
    /** The same Related recipe was chosen twice. */
    RELATED_RECIPE_DUPLICATE: 'RELATED_RECIPE_DUPLICATE',
    /** A Recipe was chosen as its own Related recipe. */
    RELATED_RECIPE_SELF: 'RELATED_RECIPE_SELF',
    /** An uploaded picture is larger than MAX_PICTURE_BYTES. */
    PICTURE_TOO_LARGE: 'PICTURE_TOO_LARGE',
    /** An uploaded picture has more pixels than MAX_PIXELS. */
    PICTURE_TOO_MANY_PIXELS: 'PICTURE_TOO_MANY_PIXELS',
    /** An upload is not a readable JPEG, PNG, WebP or HEIC picture. */
    PICTURE_UNSUPPORTED: 'PICTURE_UNSUPPORTED',
    /**
     * A Picture does not exist, or the acting User may not have it: saving a Recipe names one that is neither the
     * Recipe's own nor a pending upload of theirs, such as one deleted 24 hours after it was uploaded.
     */
    PICTURE_NOT_FOUND: 'PICTURE_NOT_FOUND'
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
