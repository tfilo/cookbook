// Server functions for the Profile page and the email change link. Each one resolves the session where it needs one,
// validates its input with the schema the form uses, calls the profile services with the current wall-clock time, and
// turns a refused change into an error code that the page translates. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { runForActor, toResult, type ActionResult } from '../action-result';
import { linkTokenSchema } from '../auth/auth.schema';
import type { SessionUser } from '../auth/auth.types';
import { wallClockNow } from '../wall-clock';
import { getMailDeps } from '../mail/mailer.server';
import { ProfileError, ProfileErrorCode, isProfileError } from './profile.errors';
import { emailChangeSchema, passwordChangeSchema, personalSettingsChangeSchema, usernameChangeSchema } from './profile.schema';
import {
    changePassword,
    changePersonalSettings,
    changeUsername,
    checkEmailChangeToken,
    confirmEmailChange,
    getPersonalSettings,
    requestEmailChange
} from './profile.server';

/** The outcome of a change on the Profile page: its value, or why it was refused. */
export type ProfileResult<T> = ActionResult<T, ProfileErrorCode>;

/** Runs `act` for the logged-in User and their session cookie's token. Without a session the change is refused. */
const run = <T>(act: (actor: SessionUser, sessionToken: string) => Promise<T>): Promise<ProfileResult<T>> =>
    runForActor(isProfileError, () => new ProfileError(ProfileErrorCode.UNAUTHENTICATED), act);

export const changePasswordFn = createServerFn({ method: 'POST' })
    .validator(passwordChangeSchema)
    .handler(({ data }) => run((actor, sessionToken) => changePassword(actor, sessionToken, data, wallClockNow())));

export const requestEmailChangeFn = createServerFn({ method: 'POST' })
    .validator(emailChangeSchema)
    .handler(({ data }) => run((actor) => requestEmailChange(getMailDeps(), actor, data, wallClockNow())));

export const changeUsernameFn = createServerFn({ method: 'POST' })
    .validator(usernameChangeSchema)
    .handler(({ data }) => run((actor) => changeUsername(actor, data, wallClockNow())));

export const getPersonalSettingsFn = createServerFn({ method: 'GET' }).handler(() => run((actor) => getPersonalSettings(actor)));

export const changePersonalSettingsFn = createServerFn({ method: 'POST' })
    .validator(personalSettingsChangeSchema)
    .handler(({ data }) => run((actor) => changePersonalSettings(actor, data, wallClockNow())));

export const checkEmailChangeTokenFn = createServerFn({ method: 'GET' })
    .validator(linkTokenSchema)
    .handler(({ data }): Promise<ProfileResult<{ email: string }>> =>
        toResult(isProfileError, () => checkEmailChangeToken(data.token, wallClockNow()))
    );

export const confirmEmailChangeFn = createServerFn({ method: 'POST' })
    .validator(linkTokenSchema)
    .handler(({ data }): Promise<ProfileResult<void>> => toResult(isProfileError, () => confirmEmailChange(data.token, wallClockNow())));
