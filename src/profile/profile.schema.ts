// Validation shared by the Profile page (browser) and the profile server functions.
// Messages are looked up when a value is validated, so they always follow the current language.
import { z } from 'zod';
import { currentPasswordSchema, emailSchema, newPasswordShape, usernameSchema, withMatchingPasswords } from '../auth/auth.schema';

// The current password proves that whoever changes the password or the email is the User, not someone using a session
// left open.

/** A new password that follows the password rules, typed twice, and the current one. */
export const passwordChangeSchema = withMatchingPasswords(z.object({ currentPassword: currentPasswordSchema, ...newPasswordShape }));

/** The new email, which takes effect once its verification link is used, and the current password. */
export const emailChangeSchema = z.object({ email: emailSchema, currentPassword: currentPasswordSchema });

/** The new username. */
export const usernameChangeSchema = z.object({ username: usernameSchema });

const personalSettingsSchema = z.object({
    /** Whether the User gets the daily New recipes notification. */
    newRecipesNotification: z.boolean(),
    /** Whether Recepty shows them Compact cards on a small screen. */
    compactCards: z.boolean()
});

/** The settings the User turned on or off, at least one; those left out stay as they are. */
export const personalSettingsChangeSchema = personalSettingsSchema
    .partial()
    .refine((change) => Object.values(change).some((value) => value !== undefined));

export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
export type EmailChangeInput = z.infer<typeof emailChangeSchema>;
export type UsernameChangeInput = z.infer<typeof usernameChangeSchema>;
export type PersonalSettings = z.infer<typeof personalSettingsSchema>;
export type PersonalSettingsChange = z.infer<typeof personalSettingsChangeSchema>;
