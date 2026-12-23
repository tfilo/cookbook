// Validation shared by the Recipe form (browser) and the Recipes server functions.
// Messages are looked up when a value is validated, so they always follow the current language.
import { z } from 'zod';
import { i18n } from '../i18n';
import { translated } from '../validation';
import { PICTURES_MAX } from './pictures.schema';

/** The longest name of a Recipe. */
export const RECIPE_NAME_MAX_LENGTH = 100;
/** The longest short description of a Recipe, shown on its card. */
export const DESCRIPTION_MAX_LENGTH = 160;
/** The fewest and the most Servings a Recipe can have. */
export const SERVINGS_MIN = 1;
export const SERVINGS_MAX = 100;
/** The longest Method of a Section, counted as typed. */
export const METHOD_MAX_LENGTH = 10_000;
/** The most Sources a Recipe can have, and the longest one. */
export const SOURCES_MAX = 20;
export const SOURCE_MAX_LENGTH = 500;
/** The most Sections a Recipe can have, and the longest name of one. */
export const SECTIONS_MAX = 20;
export const SECTION_NAME_MAX_LENGTH = 100;
/** The most Ingredients a Section can have, and the longest name of one. */
export const INGREDIENTS_MAX = 50;
export const INGREDIENT_NAME_MAX_LENGTH = 100;
/** The most Related recipes a Recipe can have. */
export const RELATED_RECIPES_MAX = 10;
/** The smallest and the largest quantity of an Ingredient, with at most two decimals. */
const QUANTITY_MIN = 0.01;
const QUANTITY_MAX = 99_999.99;

/** A whole number written with digits only: no sign, decimal point, comma or exponent. */
const WHOLE_NUMBER = /^\d+$/;
/** A positive number with at most two decimals after a dot: no sign, exponent or thousands separator. */
const QUANTITY = /^\d+(\.\d{1,2})?$/;

/** Whether `text` is a quantity written with a dot, from QUANTITY_MIN to QUANTITY_MAX with at most two decimals. */
export function isQuantity(text: string): boolean {
    return QUANTITY.test(text) && Number(text) >= QUANTITY_MIN && Number(text) <= QUANTITY_MAX;
}

const required = translated('validation.required');

/** Text without the spaces around it, at least one character long; `tooLong` is the message past `max` characters. */
export const requiredText = (max: number, tooLong: string) =>
    z
        .string({ error: required })
        .trim()
        .min(1, { error: required })
        .max(max, { error: translated(tooLong, { max }) });

/** Optional text without the spaces around it: none when nothing is left. */
export const optionalText = (max: number, tooLong: string) =>
    z
        .string({ error: required })
        .trim()
        .max(max, { error: translated(tooLong, { max }) })
        .transform((text) => (text === '' ? null : text));

/** Servings as typed: none when empty, otherwise a whole number from SERVINGS_MIN to SERVINGS_MAX. */
const servingsSchema = z
    .string({ error: required })
    .trim()
    .refine((text) => text === '' || (WHOLE_NUMBER.test(text) && Number(text) >= SERVINGS_MIN && Number(text) <= SERVINGS_MAX), {
        error: translated('validation.servings.invalid', { min: SERVINGS_MIN, max: SERVINGS_MAX })
    })
    .transform((text) => (text === '' ? null : Number(text)));

/** A Method, kept exactly as typed with its line breaks and empty lines; none when it is only whitespace. */
export const methodSchema = z
    .string({ error: required })
    .max(METHOD_MAX_LENGTH, { error: translated('validation.method.tooLong') })
    .transform((method) => (method.trim() === '' ? null : method));

/**
 * A quantity as typed, with a decimal comma or a dot: none when empty, otherwise a number from QUANTITY_MIN to
 * QUANTITY_MAX with at most two decimals, given as written with a dot (such as "0.5") so no precision is lost.
 */
const quantitySchema = z
    .string({ error: required })
    .trim()
    .transform((text) => text.replace(',', '.'))
    .refine((text) => text === '' || isQuantity(text), {
        error: translated('validation.quantity.invalid')
    })
    .transform((text) => (text === '' ? null : text));

/** One line of a Section: its name, the id of its Unit and its quantity, which only some Units require. */
const ingredientSchema = z.object({
    name: requiredText(INGREDIENT_NAME_MAX_LENGTH, 'validation.name.tooLong'),
    unitId: z.uuid({ error: translated('validation.unit.required') }),
    quantity: quantitySchema
});

/** A Section: an optional name and at least one Ingredient or a Method that is not only whitespace. */
const sectionSchema = z
    .object({
        name: optionalText(SECTION_NAME_MAX_LENGTH, 'validation.name.tooLong'),
        ingredients: z
            .array(ingredientSchema, { error: required })
            .max(INGREDIENTS_MAX, { error: translated('validation.ingredients.tooMany', { max: INGREDIENTS_MAX }) }),
        method: methodSchema
    })
    .refine((section) => section.ingredients.length > 0 || section.method !== null, {
        // Shown under the Section's Method, where the User can fix it without adding an Ingredient.
        path: ['method'],
        error: translated('validation.section.empty')
    });

/** Everything a Creator or an Admin enters for a new Recipe, as the form holds it. */
export const recipeFormSchema = z.object({
    name: requiredText(RECIPE_NAME_MAX_LENGTH, 'validation.name.tooLong'),
    description: optionalText(DESCRIPTION_MAX_LENGTH, 'validation.description.tooLong'),
    servings: servingsSchema,
    categoryId: z.uuid({ error: translated('validation.category.required') }),
    tagIds: z.array(z.uuid({ error: translated('validation.tag.invalid') }), { error: required }).transform((ids) => [...new Set(ids)]),
    sources: z
        .array(requiredText(SOURCE_MAX_LENGTH, 'validation.source.tooLong'), { error: required })
        .max(SOURCES_MAX, { error: translated('validation.sources.tooMany', { max: SOURCES_MAX }) }),
    sections: z
        .array(sectionSchema, { error: required })
        .max(SECTIONS_MAX, { error: translated('validation.sections.tooMany', { max: SECTIONS_MAX }) }),
    /** The Recipe's Pictures in their order, the first being the cover: its own, and pending uploads to attach. */
    pictureIds: z
        .array(z.uuid({ error: translated('validation.picture.invalid') }), { error: required })
        .max(PICTURES_MAX, { error: translated('validation.pictures.tooMany', { max: PICTURES_MAX }) })
        .transform((ids) => [...new Set(ids)]),
    /** The Related recipes in the order shown, each one once. That none is the Recipe itself is checked when it is saved. */
    relatedIds: z
        .array(z.uuid({ error: translated('validation.relatedRecipe.invalid') }), { error: required })
        .max(RELATED_RECIPES_MAX, { error: translated('validation.relatedRecipes.tooMany', { max: RELATED_RECIPES_MAX }) })
        .refine((ids) => new Set(ids).size === ids.length, { error: translated('validation.relatedRecipes.duplicate') })
});

/** A Unit as the Recipe form knows it: whether its Ingredients need a quantity. */
export type UnitRequirement = { id: string; requiresQuantity: boolean };

/**
 * The Recipe form's validation in the browser: recipeFormSchema, and a quantity under every Ingredient whose Unit, one
 * of `units`, requires one. The server checks the same against the Units as they are when the Recipe is saved.
 */
export function recipeFormSchemaFor(units: readonly UnitRequirement[]) {
    const requiring = new Set(units.filter((unit) => unit.requiresQuantity).map((unit) => unit.id));
    return recipeFormSchema.superRefine((recipe, context) => {
        recipe.sections.forEach((section, sectionIndex) =>
            section.ingredients.forEach((ingredient, ingredientIndex) => {
                if (ingredient.quantity === null && requiring.has(ingredient.unitId)) {
                    context.addIssue({
                        code: 'custom',
                        path: ['sections', sectionIndex, 'ingredients', ingredientIndex, 'quantity'],
                        message: i18n.t('validation.quantity.required')
                    });
                }
            })
        );
    });
}

/** Names the Recipe to open. */
export const recipeIdSchema = z.object({ id: z.uuid({ error: translated('validation.id.invalid') }) });

/** Names the Recipes whose names and covers to show. There is no limit on Bookmarks, so there is none here. */
export const recipeIdsSchema = z.object({ ids: z.array(z.uuid({ error: translated('validation.id.invalid') }), { error: required }) });

/** Names the Recipe to change and gives all its new values, validated like a new Recipe's. */
export const recipeUpdateSchema = recipeFormSchema.extend(recipeIdSchema.shape);

/** The most Recipes one page of the Related recipes autocomplete asks for, and the last page it may ask for, from 0. */
export const RELATED_SEARCH_PAGE_SIZE_MAX = 50;
const RELATED_SEARCH_PAGE_MAX = 10_000;
const pageInvalid = translated('validation.page.invalid');
const pageSizeInvalid = translated('validation.pageSize.invalid', { max: RELATED_SEARCH_PAGE_SIZE_MAX });

/**
 * One page of the Recipes the Related recipes autocomplete offers: `q` is matched against their names, `page` counts
 * from 0, and `excludeId` names the Recipe being changed, which is never offered.
 */
export const relatedRecipeSearchSchema = z.object({
    q: z
        .string({ error: required })
        .trim()
        .max(RECIPE_NAME_MAX_LENGTH, { error: translated('validation.search.tooLong', { max: RECIPE_NAME_MAX_LENGTH }) }),
    page: z.int({ error: pageInvalid }).min(0, { error: pageInvalid }).max(RELATED_SEARCH_PAGE_MAX, { error: pageInvalid }),
    pageSize: z
        .int({ error: pageSizeInvalid })
        .min(1, { error: pageSizeInvalid })
        .max(RELATED_SEARCH_PAGE_SIZE_MAX, { error: pageSizeInvalid }),
    excludeId: z.uuid({ error: translated('validation.id.invalid') }).optional()
});

export type RelatedRecipeSearch = z.output<typeof relatedRecipeSearchSchema>;

/** The form's values, before validation. */
export type RecipeFormValues = z.input<typeof recipeFormSchema>;
/** A Recipe to save, as validated. */
export type RecipeInput = z.output<typeof recipeFormSchema>;
