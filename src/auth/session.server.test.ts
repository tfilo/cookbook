import { argon2 } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createInMemoryMailer, linkTokenOf, mailSetup } from '../../test/in-memory-mailer';
import { expectSucceededOrRefused, raceForLoginLimits, raceForUser } from '../../test/race';
import { createTestUser, createTestUserWithOldHash } from '../../test/test-user';
import { toDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import { Role, UserState } from '../generated/prisma/client';
import { changePassword, changeUsername, confirmEmailChange, requestEmailChange } from '../profile/profile.server';
import { disableUser, enableUser } from '../users/users.server';
import { AuthErrorCode } from './auth.errors';
import { hashPassword } from './password.server';
import { resetPassword, sendPasswordLink } from './password-reset.server';
import { deleteExpiredSessions, login, logout, resolveSession } from './session.server';
import { hashToken } from './token.server';

// The real argon2, recorded, so a test can compare how much work two logins did.
vi.mock('node:crypto', async (importOriginal) => {
    const original = await importOriginal<typeof import('node:crypto')>();
    return { ...original, argon2: vi.fn(original.argon2) };
});

const NOW = '2026-12-08T10:00:00';
const PASSWORD = 'Abcdefghij12';
const NEW_PASSWORD = 'Zyxwvutsrq98';

describe('login', () => {
    it('starts a session for a username and password, which then identifies the User', async () => {
        const user = await createTestUser('jana', NOW, { password: PASSWORD, role: Role.ADMIN });

        const { token } = await login({ identifier: 'jana', password: PASSWORD }, NOW);

        const session = await resolveSession(token, NOW);
        expect(session?.user).toEqual({
            id: user.id,
            username: 'jana',
            email: 'jana@example.com',
            role: Role.ADMIN,
            compactCards: true
        });
    });

    it('accepts the email instead of the username, ignoring letter case', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });

        const { token } = await login({ identifier: 'Jana@Example.COM', password: PASSWORD }, NOW);

        expect((await resolveSession(token, NOW))?.user.username).toBe('jana');
    });

    it.each([
        ['a wrong password', 'jana', 'Abcdefghij13'],
        ['an unknown username', 'peter', PASSWORD],
        ['an unknown email', 'peter@example.com', PASSWORD]
    ])('refuses %s with one message that does not say which part is wrong', async (_, identifier, password) => {
        await createTestUser('jana', NOW, { password: PASSWORD });

        await expect(login({ identifier, password }, NOW)).rejects.toMatchObject({ code: AuthErrorCode.INVALID_CREDENTIALS });
    });

    it.each([
        [UserState.PENDING, AuthErrorCode.USER_PENDING],
        [UserState.DISABLED, AuthErrorCode.USER_DISABLED]
    ])('refuses a %s User with the right password, saying why', async (state, code) => {
        await createTestUser('jana', NOW, { state, password: PASSWORD });

        await expect(login({ identifier: 'jana', password: PASSWORD }, NOW)).rejects.toMatchObject({ code });
        await expect(login({ identifier: 'jana', password: 'Abcdefghij13' }, NOW)).rejects.toMatchObject({
            code: AuthErrorCode.INVALID_CREDENTIALS
        });
        expect(await db.session.count()).toBe(0);
    });

    it('stores only a hash of the session token', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });

        const { token } = await login({ identifier: 'jana', password: PASSWORD }, NOW);

        const [stored] = await db.session.findMany();
        expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
        expect(stored.tokenHash).not.toContain(token);
    });
});

describe('login at the same moment as a change that logs the User out', () => {
    const logIn = () => login({ identifier: 'jana', password: PASSWORD }, NOW);

    const orders = [
        { order: 'the change comes first', lastFirst: false },
        { order: 'the login comes first', lastFirst: true }
    ];

    it.each(orders)('leaves no session when an Admin disables the User and $order', async ({ lastFirst }) => {
        const user = await createTestUser('jana', NOW, { password: PASSWORD });
        const admin = await createTestUser('peter', NOW, { role: Role.ADMIN });

        const [disabled, loggedIn] = await raceForUser(user.id, [() => disableUser(admin, user.id, NOW), logIn], { lastFirst });

        expect(disabled.status).toBe('fulfilled');
        expectSucceededOrRefused(loggedIn, AuthErrorCode.USER_DISABLED);
        // A session left behind would work again now.
        await enableUser(admin, user.id, NOW);
        expect(await db.session.count()).toBe(0);
    });

    it.each(orders)('leaves no session of the old password when the User changes it and $order', async ({ lastFirst }) => {
        const user = await createTestUser('jana', NOW, { password: PASSWORD });
        const change = { currentPassword: PASSWORD, password: NEW_PASSWORD, passwordConfirmation: NEW_PASSWORD };

        const [changed, loggedIn] = await raceForUser(user.id, [() => changePassword(user, 'own-session', change, NOW), logIn], {
            lastFirst
        });

        expect(changed.status).toBe('fulfilled');
        expectSucceededOrRefused(loggedIn, AuthErrorCode.INVALID_CREDENTIALS);
        expect(await db.session.count()).toBe(0);
    });

    it.each(orders)('leaves no session of the old password when it is reset from a link and $order', async ({ lastFirst }) => {
        const user = await createTestUser('jana', NOW, { password: PASSWORD });
        const mailer = createInMemoryMailer();
        await sendPasswordLink({ mailer, appUrl: 'https://cookbook.example.com' }, user, 'password-reset', NOW);
        const [email] = mailer.sent;
        const token = new URL((email.variables as { link: string }).link).searchParams.get('token')!;
        const reset = { token, password: NEW_PASSWORD, passwordConfirmation: NEW_PASSWORD };

        const [changed, loggedIn] = await raceForUser(user.id, [() => resetPassword(reset, NOW), logIn], { lastFirst });

        expect(changed.status).toBe('fulfilled');
        expectSucceededOrRefused(loggedIn, AuthErrorCode.INVALID_CREDENTIALS);
        expect(await db.session.count()).toBe(0);
    });
});

describe('login at the same moment as its username goes to another User', () => {
    it('does not log in the other User, for whom the attempt was not counted', async () => {
        const jana = await createTestUser('jana', NOW, { password: NEW_PASSWORD });
        const peter = await createTestUser('peter', NOW, { password: PASSWORD });
        const logIn = () => login({ identifier: 'jana', password: PASSWORD }, NOW);
        // The race keeps the count of this failure locked, so the login stops at counting its attempt.
        await expect(logIn()).rejects.toMatchObject({ code: AuthErrorCode.INVALID_CREDENTIALS });

        const [loggedIn, handedOver] = await raceForLoginLimits([
            logIn,
            async () => {
                await changeUsername(jana, { username: 'jana.nova' }, NOW);
                await changeUsername(peter, { username: 'jana' }, NOW);
            }
        ]);

        expect(handedOver.status).toBe('fulfilled');
        expect(loggedIn).toMatchObject({ status: 'rejected', reason: { code: AuthErrorCode.INVALID_CREDENTIALS } });
        await expect(logIn()).resolves.toBeDefined();
    });
});

describe('login after the Argon2 parameters have changed', () => {
    const CURRENT_PARAMETERS = /^\$argon2id\$v=19\$m=65536,t=3,p=1\$/;
    const WRONG_PASSWORD = 'Abcdefghij13';

    const logIn = (password = PASSWORD) => login({ identifier: 'jana', password }, NOW);
    const storedUser = () => db.user.findUniqueOrThrow({ where: { username: 'jana' } });

    it('stores a hash with the current parameters, and the same password still works', async () => {
        await createTestUserWithOldHash('jana', NOW, { password: PASSWORD });
        expect((await storedUser()).passwordHash).not.toMatch(CURRENT_PARAMETERS);

        await logIn();

        expect((await storedUser()).passwordHash).toMatch(CURRENT_PARAMETERS);
        await expect(logIn()).resolves.toBeDefined();
        await expect(logIn(WRONG_PASSWORD)).rejects.toMatchObject({ code: AuthErrorCode.INVALID_CREDENTIALS });
    });

    it('does not write a new hash when the parameters are unchanged', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        const before = await storedUser();

        await logIn();

        expect(await storedUser()).toEqual(before);
    });

    it.each([
        ['a wrong password', UserState.ACTIVE, WRONG_PASSWORD, AuthErrorCode.INVALID_CREDENTIALS],
        ['a Pending User', UserState.PENDING, PASSWORD, AuthErrorCode.USER_PENDING],
        ['a Disabled User', UserState.DISABLED, PASSWORD, AuthErrorCode.USER_DISABLED]
    ])('keeps the stored hash when the login fails for %s', async (_, state, password, code) => {
        await createTestUserWithOldHash('jana', NOW, { password: PASSWORD, state });
        const before = await storedUser();

        await expect(logIn(password)).rejects.toMatchObject({ code });

        expect(await storedUser()).toEqual(before);
    });

    it('keeps other sessions, password links, a pending email change and when the password was set', async () => {
        const user = await createTestUserWithOldHash('jana', NOW, { password: PASSWORD, createdAt: '2026-11-01T08:00:00' });
        const before = await storedUser();
        const otherSession = 'other-session';
        await db.session.create({
            data: {
                tokenHash: hashToken(otherSession),
                userId: user.id,
                expiresAt: toDbDateTime('2027-01-01T10:00:00'),
                lastUsedAt: toDbDateTime(NOW),
                createdAt: toDbDateTime(NOW)
            }
        });
        const passwordMail = mailSetup();
        await sendPasswordLink(passwordMail.deps, user, 'password-reset', NOW);
        const emailMail = mailSetup();
        await requestEmailChange(emailMail.deps, user, { email: 'jana.nova@example.com', currentPassword: PASSWORD }, NOW);

        await logIn();

        const after = await storedUser();
        expect(after).toEqual({ ...before, passwordHash: after.passwordHash });
        expect(after.passwordHash).not.toBe(before.passwordHash);
        expect(await resolveSession(otherSession, NOW)).not.toBeNull();
        const verification = emailMail.mailer.sent.find((email) => email.to === 'jana.nova@example.com')!;
        await expect(confirmEmailChange(linkTokenOf(verification, 'email-change-verification'), NOW)).resolves.toBeUndefined();
        const token = linkTokenOf(passwordMail.mailer.sent[0], 'password-reset');
        await expect(resetPassword({ token, password: NEW_PASSWORD, passwordConfirmation: NEW_PASSWORD }, NOW)).resolves.toBeUndefined();
    });

    it('lets two simultaneous logins in while the hash is being replaced', async () => {
        const user = await createTestUserWithOldHash('jana', NOW, { password: PASSWORD });

        const outcomes = await raceForUser(user.id, [() => logIn(), () => logIn()]);

        expect(outcomes).toMatchObject([{ status: 'fulfilled' }, { status: 'fulfilled' }]);
        expect(await db.session.count()).toBe(2);
        expect((await storedUser()).passwordHash).toMatch(CURRENT_PARAMETERS);
        await expect(logIn()).resolves.toBeDefined();
    });

    it.each([
        ['the reset comes first', false],
        ['the login comes first', true]
    ])('keeps the new password when it is reset from a link at the same moment and %s', async (_, lastFirst) => {
        const user = await createTestUserWithOldHash('jana', NOW, { password: PASSWORD });
        const { mailer, deps } = mailSetup();
        await sendPasswordLink(deps, user, 'password-reset', NOW);
        const reset = { token: linkTokenOf(mailer.sent[0], 'password-reset'), password: NEW_PASSWORD, passwordConfirmation: NEW_PASSWORD };

        const [changed, loggedIn] = await raceForUser(user.id, [() => resetPassword(reset, NOW), () => logIn()], { lastFirst });

        expect(changed.status).toBe('fulfilled');
        expectSucceededOrRefused(loggedIn, AuthErrorCode.INVALID_CREDENTIALS);
        expect(await db.session.count()).toBe(0);
        await expect(logIn(NEW_PASSWORD)).resolves.toBeDefined();
        await expect(logIn()).rejects.toMatchObject({ code: AuthErrorCode.INVALID_CREDENTIALS });
    });

    it('counts as one failed login when it checks the password twice because the hash was replaced', async () => {
        const user = await createTestUserWithOldHash('jana', NOW, { password: PASSWORD, state: UserState.DISABLED });
        const failTimes = async (times: number) => {
            for (let i = 0; i < times; i++) {
                await expect(logIn(WRONG_PASSWORD)).rejects.toMatchObject({ code: AuthErrorCode.INVALID_CREDENTIALS });
            }
        };
        await failTimes(8);
        // The stored hash is replaced by another one of the same password while the login checks it.
        const passwordHash = await hashPassword(PASSWORD);
        const original = vi.mocked(argon2).getMockImplementation()!;
        vi.mocked(argon2).mockClear();
        vi.mocked(argon2).mockImplementationOnce((algorithm, parameters, callback) => {
            void db.user.update({ where: { id: user.id }, data: { passwordHash } }).then(() => original(algorithm, parameters, callback));
        });

        await expect(logIn()).rejects.toMatchObject({ code: AuthErrorCode.USER_DISABLED });

        // Checked against the old hash and hashed again, then checked against the new one.
        expect(argon2).toHaveBeenCalledTimes(3);
        await failTimes(1);
        await expect(logIn(WRONG_PASSWORD)).rejects.toMatchObject({ code: AuthErrorCode.TOO_MANY_FAILED_LOGINS });
    });

    it('does the same Argon2 work for a wrong password as for an unknown username, once the hash is replaced', async () => {
        await createTestUserWithOldHash('jana', NOW, { password: PASSWORD });
        await logIn();
        const refused = (identifier: string) =>
            expect(login({ identifier, password: WRONG_PASSWORD }, NOW)).rejects.toMatchObject({ code: AuthErrorCode.INVALID_CREDENTIALS });
        // The first login with an unknown username also makes the hash that all of them are checked against.
        await refused('peter');
        const workOf = async (identifier: string) => {
            vi.mocked(argon2).mockClear();
            await refused(identifier);
            return vi
                .mocked(argon2)
                .mock.calls.map(([algorithm, { memory, passes, parallelism, tagLength }]) => [
                    algorithm,
                    { memory, passes, parallelism, tagLength }
                ]);
        };

        const wrongPassword = await workOf('jana');

        expect(wrongPassword).toEqual([['argon2id', { memory: 65536, passes: 3, parallelism: 1, tagLength: 32 }]]);
        expect(await workOf('peter')).toEqual(wrongPassword);
    });
});

describe('resolveSession', () => {
    async function loggedIn(now = NOW) {
        await createTestUser('jana', NOW, { password: PASSWORD });
        return (await login({ identifier: 'jana', password: PASSWORD }, now)).token;
    }

    it('keeps a session for 30 days after login, and not from then on', async () => {
        // Two sessions from the same moment, because resolving one also extends it.
        const first = await loggedIn('2026-12-08T10:00:00');
        const second = (await login({ identifier: 'jana', password: PASSWORD }, '2026-12-08T10:00:00')).token;

        expect(await resolveSession(first, '2027-01-07T09:59:59')).not.toBeNull();
        expect(await resolveSession(second, '2027-01-07T10:00:00')).toBeNull();
    });

    it('extends the session to 30 days from each use', async () => {
        const token = await loggedIn('2026-12-08T10:00:00');

        const used = await resolveSession(token, '2026-12-28T10:00:00');

        expect(used?.expiresAt).toBe('2027-01-27T10:00:00');
        expect(await resolveSession(token, '2027-01-27T09:59:59')).not.toBeNull();
    });

    it('deletes an expired session, so it cannot be used again', async () => {
        const token = await loggedIn('2026-12-08T10:00:00');

        expect(await resolveSession(token, '2027-01-07T10:00:00')).toBeNull();

        expect(await db.session.count()).toBe(0);
        expect(await resolveSession(token, '2026-12-09T10:00:00')).toBeNull();
    });

    it('ignores a token it never issued', async () => {
        await loggedIn();

        expect(await resolveSession('not-a-token', NOW)).toBeNull();
    });

    it('stops working when the User is no longer Active', async () => {
        const token = await loggedIn();

        await db.user.update({ where: { username: 'jana' }, data: { state: UserState.DISABLED } });

        expect(await resolveSession(token, NOW)).toBeNull();
    });
});

describe('logout', () => {
    it('ends only the session it is given', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        const first = (await login({ identifier: 'jana', password: PASSWORD }, NOW)).token;
        const second = (await login({ identifier: 'jana', password: PASSWORD }, NOW)).token;

        await logout(first);

        expect(await resolveSession(first, NOW)).toBeNull();
        expect(await resolveSession(second, NOW)).not.toBeNull();
    });
});

describe('deleteExpiredSessions', () => {
    it('deletes a session from its expiresAt on, without its cookie, and keeps one that expires a second later', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        // Both sessions last 30 days, so they expire at 2027-01-07T10:00:00 and 10:00:01.
        const expiring = (await login({ identifier: 'jana', password: PASSWORD }, '2026-12-08T10:00:00')).token;
        const valid = (await login({ identifier: 'jana', password: PASSWORD }, '2026-12-08T10:00:01')).token;

        expect(await deleteExpiredSessions('2027-01-07T09:59:59')).toBe(0);
        expect(await db.session.count()).toBe(2);

        expect(await deleteExpiredSessions('2027-01-07T10:00:00')).toBe(1);

        expect(await db.session.count()).toBe(1);
        expect(await resolveSession(expiring, '2026-12-09T10:00:00')).toBeNull();
        expect(await resolveSession(valid, '2027-01-07T10:00:00')).not.toBeNull();
    });

    it('can run again, or at the same time, with nothing left to delete', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await login({ identifier: 'jana', password: PASSWORD }, NOW);

        const counts = await Promise.all([deleteExpiredSessions('2027-01-07T10:00:00'), deleteExpiredSessions('2027-01-07T10:00:00')]);

        expect(counts[0] + counts[1]).toBe(1);
        expect(await deleteExpiredSessions('2027-01-07T10:00:00')).toBe(0);
    });
});
