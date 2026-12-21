// Validation shared by the Recipe form (browser) and the Recipes server functions.
// Messages are looked up when a value is validated, so they always follow the current language.
import { z } from 'zod';
import { translated } from '../validation';

/** The longest name of a Recipe. */
export const RECIPE_NAME_MAX_LENGTH = 100;
/** The longest short description of a Recipe, shown on its card. */
export const DESCRIPTION_MAX_LENGTH = 160;
/** The fewest and the most Servings a Recipe can have. */
export const SERVINGS_MIN = 1;
export const SERVINGS_MAX = 100;
/** The longest Method, counted as typed. */
export const METHOD_MAX_LENGTH = 10_000;
/** The most Sources a Recipe can have, and the longest one. */
export const SOURCES_MAX = 20;
export const SOURCE_MAX_LENGTH = 500;

/** A whole number written with digits only: no sign, decimal point, comma or exponent. */
const WHOLE_NUMBER = /^\d+$/;

const required = translated('validation.required');

/** Text without the spaces around it, at least one character long; `tooLong` is the message past `max` characters. */
const requiredText = (max: number, tooLong: string) =>
    z
        .string({ error: required })
        .trim()
        .min(1, { error: required })
        .max(max, { error: translated(tooLong, { max }) });

/** Optional text without the spaces around it: none when nothing is left. */
const optionalText = (max: number, tooLong: string) =>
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
const methodSchema = z
    .string({ error: required })
    .max(METHOD_MAX_LENGTH, { error: translated('validation.method.tooLong') })
    .transform((method) => (method.trim() === '' ? null : method));

/** Everything a Creator or an Admin enters for a new Recipe, as the form holds it. */
export const recipeFormSchema = z.object({
    name: requiredText(RECIPE_NAME_MAX_LENGTH, 'validation.name.tooLong'),
    description: optionalText(DESCRIPTION_MAX_LENGTH, 'validation.description.tooLong'),
    servings: servingsSchema,
    categoryId: z.uuid({ error: translated('validation.category.required') }),
    tagIds: z.array(z.uuid({ error: translated('validation.tag.invalid') }), { error: required }).transform((ids) => [...new Set(ids)]),
    method: methodSchema,
    sources: z
        .array(requiredText(SOURCE_MAX_LENGTH, 'validation.source.tooLong'), { error: required })
        .max(SOURCES_MAX, { error: translated('validation.sources.tooMany', { max: SOURCES_MAX }) })
});

/** Names the Recipe to open. */
export const recipeIdSchema = z.object({ id: z.uuid({ error: translated('validation.id.invalid') }) });

/** The form's values, before validation. */
export type RecipeFormValues = z.input<typeof recipeFormSchema>;
/** A Recipe to save, as validated. */
export type RecipeInput = z.output<typeof recipeFormSchema>;
