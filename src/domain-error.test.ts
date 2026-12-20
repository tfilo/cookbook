import { describe, expect, it } from 'vitest';
import { AuthError, AuthErrorCode, isAuthError } from './auth/auth.errors';
import { DomainError } from './domain-error';
import { ProfileError, ProfileErrorCode, isProfileError } from './profile/profile.errors';
import { UsersError, UsersErrorCode, isUsersError } from './users/users.errors';

const modules = [
    { name: 'AuthError', error: new AuthError(AuthErrorCode.TOKEN_USED), code: 'TOKEN_USED', guard: isAuthError },
    { name: 'ProfileError', error: new ProfileError(ProfileErrorCode.WRONG_PASSWORD), code: 'WRONG_PASSWORD', guard: isProfileError },
    { name: 'UsersError', error: new UsersError(UsersErrorCode.LAST_ADMIN), code: 'LAST_ADMIN', guard: isUsersError }
];

describe('DomainError', () => {
    it.each(modules)('$name has its code and its name', ({ name, error, code }) => {
        expect(error).toBeInstanceOf(DomainError);
        expect(error).toBeInstanceOf(Error);
        expect(error.code).toBe(code);
        expect(error.message).toBe(code);
        expect(error.name).toBe(name);
    });

    it.each(modules)('$name is recognised by the guard of its own module only', ({ name, error }) => {
        expect(modules.filter(({ guard }) => guard(error)).map((module) => module.name)).toEqual([name]);
    });
});
