// Validation shared by the Kategórie page (browser) and the categories server functions.
// Messages are looked up when a value is validated, so they always follow the current language.
import { z } from 'zod';
import { translated } from '../validation';

/** The longest name of a Category. */
export const CATEGORY_NAME_MAX_LENGTH = 50;

/** A Category's name, without the spaces around it. */
const categoryNameSchema = z
    .string({ error: translated('validation.required') })
    .trim()
    .min(1, { error: translated('validation.required') })
    .max(CATEGORY_NAME_MAX_LENGTH, { error: translated('validation.name.tooLong', { max: CATEGORY_NAME_MAX_LENGTH }) });

/** Names the Category an Admin acts on. */
export const categoryIdSchema = z.object({ categoryId: z.uuid({ error: translated('validation.categoryId.invalid') }) });

/** The name an Admin types for a new or renamed Category: the form's only field. */
export const categoryNameFormSchema = z.object({ name: categoryNameSchema });

/** A Category an Admin adds. */
export const createCategorySchema = categoryNameFormSchema;

/** A new name for a Category. */
export const renameCategorySchema = categoryIdSchema.extend({ name: categoryNameSchema });

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type RenameCategoryInput = z.infer<typeof renameCategorySchema>;
