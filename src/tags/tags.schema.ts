// Validation shared by the Značky page (browser) and the tags server functions.
// Messages are looked up when a value is validated, so they always follow the current language.
import { z } from 'zod';
import { translated } from '../validation';

/** The longest name of a Tag. */
export const TAG_NAME_MAX_LENGTH = 50;

/** A Tag's name, without the spaces around it. */
const tagNameSchema = z
    .string({ error: translated('validation.required') })
    .trim()
    .min(1, { error: translated('validation.required') })
    .max(TAG_NAME_MAX_LENGTH, { error: translated('validation.name.tooLong', { max: TAG_NAME_MAX_LENGTH }) });

/** Names the Tag an Admin acts on. */
export const tagIdSchema = z.object({ tagId: z.uuid({ error: translated('validation.tagId.invalid') }) });

/** The name an Admin types for a new or renamed Tag: the form's only field. */
export const tagNameFormSchema = z.object({ name: tagNameSchema });

/** A Tag an Admin adds. */
export const createTagSchema = tagNameFormSchema;

/** A new name for a Tag. */
export const renameTagSchema = tagIdSchema.extend({ name: tagNameSchema });

export type CreateTagInput = z.infer<typeof createTagSchema>;
export type RenameTagInput = z.infer<typeof renameTagSchema>;
