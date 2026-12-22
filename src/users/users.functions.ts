// Server functions for the Admin's Používatelia page. Each one resolves the session, validates its input with the shared
// schema, calls the services that manage Users with the current wall-clock time, and turns a refused operation into an error code
// that the page translates. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { runForActor, type ActionResult } from '../action-result';
import type { SessionUser } from '../auth/auth.types';
import { wallClockNow } from '../wall-clock';
import { getMailDeps } from '../mail/mailer.server';
import { UsersError, UsersErrorCode, isUsersError } from './users.errors';
import { createUserSchema, deleteUserSchema, userIdSchema, userRoleSchema } from './users.schema';
import {
    approveUser,
    changeUserRole,
    createUser,
    deleteUser,
    disableUser,
    enableUser,
    listUsers,
    rejectUser,
    type NotifiedOutcome,
    type UserListItem
} from './users.server';

/** The outcome of an action on Users: its value, or why it was refused. */
export type UsersResult<T> = ActionResult<T, UsersErrorCode>;

/** Runs `act` for the logged-in User. Without a session the request is refused. */
const run = <T>(act: (actor: SessionUser) => Promise<T>): Promise<UsersResult<T>> =>
    runForActor(isUsersError, () => new UsersError(UsersErrorCode.UNAUTHENTICATED), act);

export const listUsersFn = createServerFn({ method: 'GET' }).handler(() => run((actor): Promise<UserListItem[]> => listUsers(actor)));

export const approveUserFn = createServerFn({ method: 'POST' })
    .validator(userIdSchema)
    .handler(({ data }) => run((actor): Promise<NotifiedOutcome> => approveUser(getMailDeps(), actor, data.userId, wallClockNow())));

export const rejectUserFn = createServerFn({ method: 'POST' })
    .validator(userIdSchema)
    .handler(({ data }) => run((actor): Promise<NotifiedOutcome> => rejectUser(getMailDeps(), actor, data.userId)));

export const createUserFn = createServerFn({ method: 'POST' })
    .validator(createUserSchema)
    .handler(({ data }) => run((actor): Promise<NotifiedOutcome> => createUser(getMailDeps(), actor, data, wallClockNow())));

export const disableUserFn = createServerFn({ method: 'POST' })
    .validator(userIdSchema)
    .handler(({ data }) => run((actor) => disableUser(actor, data.userId, wallClockNow())));

export const enableUserFn = createServerFn({ method: 'POST' })
    .validator(userIdSchema)
    .handler(({ data }) => run((actor) => enableUser(actor, data.userId, wallClockNow())));

export const changeUserRoleFn = createServerFn({ method: 'POST' })
    .validator(userRoleSchema)
    .handler(({ data }) => run((actor) => changeUserRole(actor, data.userId, data.role, wallClockNow())));

export const deleteUserFn = createServerFn({ method: 'POST' })
    .validator(deleteUserSchema)
    .handler(({ data }) => run((actor) => deleteUser(actor, data.userId, data.username)));
