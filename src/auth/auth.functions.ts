// Server functions for Registration, login, sessions and password reset. Each one validates its input with the schema the form uses,
// calls the auth services with the current wall-clock time, and turns a refused operation into an error code
// that the page translates. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { toResult, type ActionResult } from '../action-result';
import { getEnv } from '../config/env.server';
import { wallClockNow } from '../wall-clock';
import { getMailDeps } from '../mail/mailer.server';
import {
    linkTokenSchema,
    loginSchema,
    passwordResetRequestSchema,
    passwordResetSchema,
    registrationCompleteSchema,
    registrationStartSchema
} from './auth.schema';
import { isAuthError } from './auth.errors';
import type { SessionUser } from './auth.types';
import { checkPasswordResetToken, requestPasswordReset, resetPassword } from './password-reset.server';
import { checkRegistrationToken, completeRegistration, startRegistration, type RegistrationDeps } from './registration.server';
import { deleteSessionCookie, getSessionCookie, readSessionUser, setSessionCookie } from './session-cookie.server';
import { login, logout } from './session.server';

function registrationDeps(): RegistrationDeps {
    return { ...getMailDeps(), registrationEnabled: getEnv().registrationEnabled };
}

/** The logged-in User, or null. Each call extends the session to 30 days, in the database and in the cookie. */
export const getCurrentUser = createServerFn({ method: 'GET' }).handler((): Promise<SessionUser | null> => readSessionUser());

export const getRegistrationEnabled = createServerFn({ method: 'GET' }).handler(() => getEnv().registrationEnabled);

export const loginFn = createServerFn({ method: 'POST' })
    .validator(loginSchema)
    .handler(({ data }) =>
        toResult(isAuthError, async () => {
            const { token } = await login(data, wallClockNow());
            setSessionCookie(token);
            return undefined;
        })
    );

export const logoutFn = createServerFn({ method: 'POST' }).handler(async (): Promise<ActionResult<undefined, never>> => {
    const token = getSessionCookie();
    if (token) {
        await logout(token);
    }
    deleteSessionCookie();
    return { ok: true, value: undefined };
});

export const startRegistrationFn = createServerFn({ method: 'POST' })
    .validator(registrationStartSchema)
    .handler(({ data }) => toResult(isAuthError, () => startRegistration(registrationDeps(), data, wallClockNow())));

export const checkRegistrationTokenFn = createServerFn({ method: 'GET' })
    .validator(linkTokenSchema)
    .handler(({ data }) => toResult(isAuthError, () => checkRegistrationToken(registrationDeps(), data.token, wallClockNow())));

export const completeRegistrationFn = createServerFn({ method: 'POST' })
    .validator(registrationCompleteSchema)
    .handler(({ data }) =>
        toResult(isAuthError, async () => {
            const user = await completeRegistration(registrationDeps(), data, wallClockNow());
            return { state: user.state };
        })
    );

export const requestPasswordResetFn = createServerFn({ method: 'POST' })
    .validator(passwordResetRequestSchema)
    // Password reset does not depend on REGISTRATION_ENABLED: it works with Registration off.
    .handler(({ data }) => toResult(isAuthError, () => requestPasswordReset(getMailDeps(), data, wallClockNow())));

export const checkPasswordResetTokenFn = createServerFn({ method: 'GET' })
    .validator(linkTokenSchema)
    .handler(({ data }) => toResult(isAuthError, () => checkPasswordResetToken(data.token, wallClockNow())));

export const resetPasswordFn = createServerFn({ method: 'POST' })
    .validator(passwordResetSchema)
    .handler(async ({ data }) => {
        const result = await toResult(isAuthError, () => resetPassword(data, wallClockNow()));
        // Every session of the User has ended; this browser's cookie, if it had one, is now useless.
        if (result.ok) {
            deleteSessionCookie();
        }
        return result;
    });
