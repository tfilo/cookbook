// Validation shared by Jednotky (browser) and its server functions for Units. Unit groups use the named-list schemas.
// Messages are looked up when a value is validated, so they always follow the current language.
import { z } from 'zod';
import { nameSchema, namedItemIdSchema } from '../named-lists/named-list.schema';
import { translated } from '../validation';

/** The longest abbreviation of a Unit. */
export const ABBREVIATION_MAX_LENGTH = 20;

/** A Unit's abbreviation, such as "g", without the spaces around it: required, at most ABBREVIATION_MAX_LENGTH characters. */
export const abbreviationSchema = z
    .string({ error: translated('validation.required') })
    .trim()
    .min(1, { error: translated('validation.required') })
    .max(ABBREVIATION_MAX_LENGTH, { error: translated('validation.abbreviation.tooLong', { max: ABBREVIATION_MAX_LENGTH }) });

/** Everything an Admin enters for a new or changed Unit. */
export const unitFormSchema = z.object({
    name: nameSchema,
    abbreviation: abbreviationSchema,
    unitGroupId: z.uuid({ error: translated('validation.unitGroup.required') }),
    requiresQuantity: z.boolean({ error: translated('validation.required') })
});

/** A changed Unit: which one, and all its values. */
export const updateUnitSchema = namedItemIdSchema.extend(unitFormSchema.shape);

export type UnitFormInput = z.infer<typeof unitFormSchema>;
export type UpdateUnitInput = z.infer<typeof updateUnitSchema>;
