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

/** Whether the User gets the daily New recipes notification. */
export const notificationsSchema = z.object({ newRecipesNotification: z.boolean() });

export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
export type EmailChangeInput = z.infer<typeof emailChangeSchema>;
export type UsernameChangeInput = z.infer<typeof usernameChangeSchema>;
export type NotificationsInput = z.infer<typeof notificationsSchema>;
