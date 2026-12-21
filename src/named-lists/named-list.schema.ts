// Validation shared by the pages of the named lists (browser) and their server functions.
// Messages are looked up when a value is validated, so they always follow the current language.
import { z } from 'zod';
import { translated } from '../validation';

/** The longest name of an item of a named list. */
export const NAME_MAX_LENGTH = 50;

/** An item's name, without the spaces around it: required, and at most NAME_MAX_LENGTH characters. */
export const nameSchema = z
    .string({ error: translated('validation.required') })
    .trim()
    .min(1, { error: translated('validation.required') })
    .max(NAME_MAX_LENGTH, { error: translated('validation.name.tooLong', { max: NAME_MAX_LENGTH }) });

/** Names the item an Admin acts on. */
export const namedItemIdSchema = z.object({ id: z.uuid({ error: translated('validation.id.invalid') }) });

/** The name an Admin types for a new or renamed item: the form's only field, and all a new item needs. */
export const nameFormSchema = z.object({ name: nameSchema });

/** A new name for an item. */
export const renameNamedItemSchema = namedItemIdSchema.extend({ name: nameSchema });

export type NameFormInput = z.infer<typeof nameFormSchema>;
export type RenameNamedItemInput = z.infer<typeof renameNamedItemSchema>;
