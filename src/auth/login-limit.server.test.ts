import { argon2 } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { linkTokenOf, mailSetup } from '../../test/in-memory-mailer';
import { connectionsWaitingForLock, raceForLoginCount } from '../../test/race';
import { createTestUser, createTestUserWithOldHash } from '../../test/test-user';
import { getEnv } from '../config/env.server';
import { db } from '../db.server';
import { UserState } from '../generated/prisma/client';
import { changePassword, changeUsername } from '../profile/profile.server';
import { AuthErrorCode } from './auth.errors';
import { deleteOldLoginFailures, MAX_COUNTS_OF_NO_USER } from './login-limit.server';
import { requestPasswordReset, resetPassword } from './password-reset.server';
import { login } from './session.server';

// The real argon2, recorded, so a test can tell whether a login got as far as the password check.
vi.mock('node:crypto', async (importOriginal) => {
    const original = await importOriginal<typeof import('node:crypto')>();
    return { ...original, argon2: vi.fn(original.argon2) };
});

const NOW = '2026-12-08T10:00:00';
const PASSWORD = 'Abcdefghij12';
const WRONG_PASSWORD = 'Abcdefghij13';
const NEW_PASSWORD = 'Zyxwvutsrq98';

const { INVALID_CREDENTIALS, LOGIN_LIMITED, USER_DISABLED, USER_PENDING } = AuthErrorCode;

/** How a login ended: 'ok', or the code it was refused with. */
async function outcomeOf(identifier: string, password: string, now = NOW): Promise<string> {
    try {
        await login({ identifier, password }, now);
        return 'ok';
    } catch (error) {
        return (error as { code?: string }).code ?? String(error);
    }
}

const guess = (identifier: string, now = NOW) => outcomeOf(identifier, WRONG_PASSWORD, now);

async function failTimes(times: number, identifier: string, now = NOW) {
    for (let i = 0; i < times; i++) {
        expect(await guess(identifier, now)).toBe(INVALID_CREDENTIALS);
    }
}

// Cheap hashing: these tests check hundreds of passwords. The parameters differ from those of createTestUserWithOldHash.
const HASHING = { memory: 2048, passes: 1, parallelism: 1 };

beforeAll(() => {
    Object.assign(getEnv().passwordHashing, HASHING);
});

let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
    log = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
    log.mockRestore();
});

describe('the limit on failed logins', () => {
    it('refuses even the right password for 1 minute after 10 failures, and accepts it from then on', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });

        await failTimes(10, 'jana');

        expect(await outcomeOf('jana', PASSWORD)).toBe(LOGIN_LIMITED);
        expect(await outcomeOf('jana', PASSWORD, '2026-12-08T10:00:59')).toBe(LOGIN_LIMITED);
        expect(await outcomeOf('jana', PASSWORD, '2026-12-08T10:01:00')).toBe('ok');
    });

    it('still accepts the right password after 9 failures', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });

        await failTimes(9, 'jana');

        expect(await outcomeOf('jana', PASSWORD)).toBe('ok');
    });

    it.each([
        ['a User', 'jana'],
        ['an unknown username', 'peter']
    ])('doubles the wait with each further failure, up to 15 minutes, for %s', async (_, identifier) => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, identifier);

        // Each guess is made in the first second after the wait before it: waits of 1, 2, 4, 8, 15 and 15 minutes.
        for (const [lastRefused, nextAllowed] of [
            ['2026-12-08T10:00:59', '2026-12-08T10:01:00'],
            ['2026-12-08T10:02:59', '2026-12-08T10:03:00'],
            ['2026-12-08T10:06:59', '2026-12-08T10:07:00'],
            ['2026-12-08T10:14:59', '2026-12-08T10:15:00'],
            ['2026-12-08T10:29:59', '2026-12-08T10:30:00'],
            ['2026-12-08T10:44:59', '2026-12-08T10:45:00']
        ]) {
            expect(await guess(identifier, lastRefused)).toBe(LOGIN_LIMITED);
            expect(await guess(identifier, nextAllowed)).toBe(INVALID_CREDENTIALS);
        }
    });

    it('does not extend the wait with attempts refused during it', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'jana');

        for (let i = 0; i < 20; i++) {
            expect(await guess('jana', '2026-12-08T10:00:30')).toBe(LOGIN_LIMITED);
        }

        expect(await outcomeOf('jana', PASSWORD, '2026-12-08T10:01:00')).toBe('ok');
    });

    it('counts only the failures of the last 15 minutes', async () => {
        await failTimes(1, 'jana', '2026-12-08T10:00:00');
        await failTimes(8, 'jana', '2026-12-08T10:10:00');

        // The first failure is exactly 15 minutes old, so these are the 9th and the 10th.
        await failTimes(2, 'jana', '2026-12-08T10:15:00');

        expect(await guess('jana', '2026-12-08T10:15:00')).toBe(LOGIN_LIMITED);
    });

    it('starts again from zero 15 minutes after a wait has ended, and not before', async () => {
        await failTimes(10, 'jana');
        await failTimes(10, 'peter');

        // The waits ended at 10:01:00.
        await failTimes(1, 'jana', '2026-12-08T10:15:59');
        expect(await guess('jana', '2026-12-08T10:15:59')).toBe(LOGIN_LIMITED);
        await failTimes(10, 'peter', '2026-12-08T10:16:00');
    });

    it('lets other Users log in meanwhile', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await createTestUser('peter', NOW, { password: PASSWORD });

        await failTimes(10, 'jana');

        expect(await outcomeOf('peter', PASSWORD)).toBe('ok');
    });

    it.each([
        [UserState.PENDING, USER_PENDING],
        [UserState.DISABLED, USER_DISABLED]
    ])('counts the refused logins of a %s User, with either password', async (state, code) => {
        await createTestUser('jana', NOW, { state, password: PASSWORD });

        for (let i = 0; i < 5; i++) {
            expect(await outcomeOf('jana', PASSWORD)).toBe(code);
            expect(await guess('jana')).toBe(INVALID_CREDENTIALS);
        }

        expect(await outcomeOf('jana', PASSWORD)).toBe(LOGIN_LIMITED);
    });

    it('counts one failure for a login that checks the password twice because the hash was replaced', async () => {
        const user = await createTestUserWithOldHash('jana', NOW, { password: PASSWORD, state: UserState.DISABLED });
        await failTimes(8, 'jana');
        // The stored hash is replaced by another one of the same password while the login checks it.
        const { passwordHash } = await createTestUser('peter', NOW, { password: PASSWORD }).then(({ id }) =>
            db.user.findUniqueOrThrow({ where: { id } })
        );
        const original = vi.mocked(argon2).getMockImplementation()!;
        vi.mocked(argon2).mockClear();
        vi.mocked(argon2).mockImplementationOnce((algorithm, parameters, callback) => {
            void db.user.update({ where: { id: user.id }, data: { passwordHash } }).then(() => original(algorithm, parameters, callback));
        });

        expect(await outcomeOf('jana', PASSWORD)).toBe(USER_DISABLED);

        // Checked against the old hash and hashed again, then checked against the new one.
        expect(argon2).toHaveBeenCalledTimes(3);
        await failTimes(1, 'jana');
        expect(await guess('jana')).toBe(LOGIN_LIMITED);
    });
});

describe('the limit for one User under different names', () => {
    it('ignores letter case', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });

        await failTimes(4, 'jana');
        await failTimes(3, 'JANA');
        await failTimes(3, 'Jana');

        expect(await outcomeOf('jANA', PASSWORD)).toBe(LOGIN_LIMITED);
    });

    it('counts the username and the email together, without telling a stranger that they belong together', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'jana');

        // Refused, but as any wrong password: "try again later" would tell whose email it is.
        expect(await outcomeOf('jana@example.com', PASSWORD)).toBe(INVALID_CREDENTIALS);
        expect(await outcomeOf('Jana@Example.com', PASSWORD, '2026-12-08T10:00:59')).toBe(INVALID_CREDENTIALS);
        expect(await outcomeOf('jana@example.com', PASSWORD, '2026-12-08T10:01:00')).toBe('ok');
    });

    it('allows 10 failures in all when the username and the email take turns', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });

        await failTimes(5, 'jana');
        await failTimes(5, 'jana@example.com');

        expect(await outcomeOf('jana', PASSWORD)).toBe(INVALID_CREDENTIALS);
        expect(await outcomeOf('jana@example.com', PASSWORD)).toBe(INVALID_CREDENTIALS);
    });

    it('answers a sequence of guesses the same way for a User as for identifiers nobody has', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        const answers = async (username: string, email: string) => {
            const seen: string[] = [];
            for (const now of [NOW, '2026-12-08T10:01:00', '2026-12-08T10:02:30', '2026-12-08T10:03:00']) {
                for (let i = 0; i < 7; i++) {
                    seen.push(await guess(username, now), await guess(email, now));
                }
                seen.push(await guess(username, now), await guess(username, now), await guess(username, now), await guess(username, now));
            }
            return seen;
        };

        const ofUser = await answers('jana', 'jana@example.com');

        expect(ofUser).toContain(LOGIN_LIMITED);
        expect(await answers('peter', 'peter@example.com')).toEqual(ofUser);
    });

    it.each([
        ['before the limit', 1],
        ['once the User is limited under their other name', 11]
    ])('does the same Argon2 work for a User as for an unknown identifier %s', async (_, failures) => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        // The first unknown identifier also makes the hash that all of them are checked against.
        await guess('nobody');
        const workOf = async (username: string, email: string) => {
            for (let i = 0; i < failures; i++) {
                await guess(username);
            }
            vi.mocked(argon2).mockClear();
            await guess(email);
            return vi.mocked(argon2).mock.calls.map(([, { memory, passes, parallelism }]) => ({ memory, passes, parallelism }));
        };

        const ofUser = await workOf('jana', 'jana@example.com');

        expect(ofUser).toEqual([HASHING]);
        expect(await workOf('peter', 'peter@example.com')).toEqual(ofUser);
    });

    it('refuses during the wait without checking the password', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'jana');
        await failTimes(10, 'peter');
        vi.mocked(argon2).mockClear();

        expect(await guess('jana')).toBe(LOGIN_LIMITED);
        expect(await guess('peter')).toBe(LOGIN_LIMITED);

        expect(argon2).not.toHaveBeenCalled();
    });

    it('keeps the count of a User who changes their username', async () => {
        const user = await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'jana');

        await changeUsername(user, { username: 'jana.nova' }, NOW);

        expect(await outcomeOf('jana.nova', PASSWORD)).toBe(INVALID_CREDENTIALS);
        expect(await outcomeOf('jana.nova', PASSWORD, '2026-12-08T10:01:00')).toBe('ok');
    });

    it('goes on refusing an identifier when a User with it is created, which so stays unnoticed', async () => {
        await failTimes(10, 'jana');

        await createTestUser('jana', NOW, { password: PASSWORD });

        expect(await outcomeOf('jana', PASSWORD)).toBe(LOGIN_LIMITED);
        expect(await outcomeOf('jana', PASSWORD, '2026-12-08T10:01:00')).toBe('ok');
    });
});

describe('simultaneous logins', () => {
    it.each([
        ['a User', 'jana'],
        ['an unknown username', 'peter']
    ])('check no more than 10 passwords for %s', async (_, identifier) => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await guess('nobody');
        vi.mocked(argon2).mockClear();

        const outcomes = await Promise.all(Array.from({ length: 30 }, () => guess(identifier)));

        expect(outcomes.filter((outcome) => outcome === INVALID_CREDENTIALS)).toHaveLength(10);
        expect(outcomes.filter((outcome) => outcome === LOGIN_LIMITED)).toHaveLength(20);
        expect(argon2).toHaveBeenCalledTimes(10);
    });

    it('refuse the right password while the 10 guesses before it are still being checked', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        const original = vi.mocked(argon2).getMockImplementation()!;
        const held: (() => void)[] = [];
        vi.mocked(argon2).mockImplementation((...parameters) => void held.push(() => original(...parameters)));
        try {
            const guesses = Array.from({ length: 10 }, (_, i) => guess(i % 2 === 0 ? 'jana' : 'jana@example.com'));
            await vi.waitFor(() => expect(held).toHaveLength(10));

            const right = outcomeOf('jana', PASSWORD);
            await vi.waitFor(() => expect(held).toHaveLength(11));
            vi.mocked(argon2).mockImplementation(original);
            held.forEach((run) => run());

            expect(await right).toBe(INVALID_CREDENTIALS);
            expect(await Promise.all(guesses)).toEqual(Array(10).fill(INVALID_CREDENTIALS));
        } finally {
            vi.mocked(argon2).mockImplementation(original);
        }
    });

    it('let only one guess through once a wait has ended', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'jana');

        const outcomes = await Promise.all(Array.from({ length: 5 }, () => guess('jana', '2026-12-08T10:01:00')));

        expect(outcomes.filter((outcome) => outcome === INVALID_CREDENTIALS)).toHaveLength(1);
    });
});

describe('a login that overlaps another change', () => {
    it('does not log in a User who takes the identifier after the attempt was counted for another one', async () => {
        const jana = await createTestUser('jana', NOW);
        const peter = await createTestUser('peter', NOW, { password: PASSWORD });

        // The attempt is counted for the first User, but waits to be stored until the second one has the username.
        const loggingIn = await db.$transaction(async (tx) => {
            await tx.$executeRaw`LOCK TABLE "LoginFailureCount" IN ACCESS EXCLUSIVE MODE`;
            const outcome = outcomeOf('jana', PASSWORD);
            await vi.waitFor(async () => expect(await connectionsWaitingForLock()).toBe(1));
            await changeUsername(jana, { username: 'jana.nova' }, NOW);
            await changeUsername(peter, { username: 'jana' }, NOW);
            // Wrapped: a promise returned from here would be waited for before the lock is released.
            return { outcome };
        });

        expect(await loggingIn.outcome).toBe(INVALID_CREDENTIALS);
        expect(await outcomeOf('jana', PASSWORD)).toBe('ok');
    });

    it('does not deadlock with a new password that clears the same counts', async () => {
        const user = await createTestUser('jana', NOW, { password: PASSWORD });
        const change = { currentPassword: PASSWORD, password: NEW_PASSWORD, passwordConfirmation: NEW_PASSWORD };

        const outcomes = await raceForLoginCount(user.id, [
            () => changePassword(user, 'own-session', change, NOW),
            () => login({ identifier: 'jana', password: WRONG_PASSWORD }, NOW)
        ]);

        expect(outcomes).toMatchObject([{ status: 'fulfilled' }, { status: 'rejected', reason: { code: INVALID_CREDENTIALS } }]);
    });
});

describe('clearing the count', () => {
    async function resetLinkToken(identifier: string) {
        const { mailer, deps } = mailSetup();
        await requestPasswordReset(deps, { identifier }, NOW);
        await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
        return linkTokenOf(mailer.sent[0], 'password-reset');
    }

    it('starts again from zero after a successful login, under the username and the email', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(5, 'jana');
        await failTimes(4, 'jana@example.com');

        expect(await outcomeOf('jana', PASSWORD)).toBe('ok');

        await failTimes(9, 'jana@example.com');
        expect(await outcomeOf('jana@example.com', PASSWORD)).toBe('ok');
        await failTimes(9, 'jana');
        expect(await outcomeOf('jana', PASSWORD)).toBe('ok');
    });

    it('"Zabudnuté heslo" works during the wait, and the new password at once, under the username and the email', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'jana');
        await failTimes(10, 'jana@example.com');

        const token = await resetLinkToken('jana');
        await resetPassword({ token, password: NEW_PASSWORD, passwordConfirmation: NEW_PASSWORD }, NOW);

        await failTimes(9, 'jana');
        expect(await outcomeOf('jana', NEW_PASSWORD)).toBe('ok');
        expect(await outcomeOf('jana@example.com', NEW_PASSWORD)).toBe('ok');
    });

    it('a password changed on the Profile page clears it too', async () => {
        const user = await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'jana');

        const change = { currentPassword: PASSWORD, password: NEW_PASSWORD, passwordConfirmation: NEW_PASSWORD };
        await changePassword(user, 'own-session', change, NOW);

        expect(await outcomeOf('jana', NEW_PASSWORD)).toBe('ok');
    });

    it('leaves the counts of others alone', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'peter');

        expect(await outcomeOf('jana', PASSWORD)).toBe('ok');

        expect(await guess('peter')).toBe(LOGIN_LIMITED);
    });
});

describe('the log', () => {
    it('names the User and the end of the wait once for each wait, and no password or typed identifier', async () => {
        const user = await createTestUser('jana', NOW, { password: PASSWORD });

        await failTimes(9, 'jana');
        expect(log).not.toHaveBeenCalled();
        await failTimes(1, 'jana');
        await guess('jana');
        await guess('jana@example.com');

        expect(log.mock.calls).toEqual([[`Too many failed logins of User ${user.id}: refused until 2026-12-08T10:01:00`]]);
    });

    it('tells of a wait that only the typed identifier has reached, as when its User was created between the failures', async () => {
        await failTimes(5, 'jana');
        const user = await createTestUser('jana', NOW, { password: PASSWORD });

        await failTimes(5, 'jana');

        expect(await guess('jana')).toBe(LOGIN_LIMITED);
        expect(log.mock.calls).toEqual([[`Too many failed logins of User ${user.id}: refused until 2026-12-08T10:01:00`]]);
    });

    it('tells of a wait of the typed identifier that starts while its User is limited under their other name', async () => {
        const user = await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'jana');
        log.mockClear();

        await failTimes(10, 'jana@example.com', '2026-12-08T10:00:30');

        expect(await guess('jana@example.com', '2026-12-08T10:00:30')).toBe(LOGIN_LIMITED);
        expect(log.mock.calls).toEqual([[`Too many failed logins of User ${user.id}: refused until 2026-12-08T10:01:30`]]);
    });

    it('does not repeat what was typed for an unknown identifier, which may hold line breaks or a password', async () => {
        await failTimes(10, 'peter\nToo many failed logins');

        expect(log.mock.calls).toEqual([['Too many failed logins of an unknown username or email: refused until 2026-12-08T10:01:00']]);
    });

    it('says nothing when the 10th attempt succeeds', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(9, 'jana');

        expect(await outcomeOf('jana', PASSWORD)).toBe('ok');

        expect(log).not.toHaveBeenCalled();
    });
});

describe('the stored counts', () => {
    it('hold no typed identifier', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });

        await guess('jana@example.com');
        await guess('peter@example.com');

        const stored = JSON.stringify(await db.loginFailureCount.findMany());
        expect(stored).not.toMatch(/jana|peter|example/i);
    });

    it('are deleted by the cleanup 15 minutes after the last failure or the end of the wait', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(1, 'jana');
        await failTimes(10, 'peter');

        expect(await deleteOldLoginFailures('2026-12-08T10:14:59')).toBe(0);
        // One row for what was typed and one for whose it is.
        expect(await deleteOldLoginFailures('2026-12-08T10:15:00')).toBe(2);
        expect(await deleteOldLoginFailures('2026-12-08T10:15:59')).toBe(0);
        expect(await deleteOldLoginFailures('2026-12-08T10:16:00')).toBe(2);
        expect(await db.loginFailureCount.count()).toBe(0);
    });

    it('are deleted without waiting for a row in use, which is left for the next run', async () => {
        await failTimes(1, 'peter');
        const later = '2026-12-08T10:15:00';

        await db.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT key FROM "LoginFailureCount" WHERE key LIKE 'typed:%' FOR UPDATE`;
            expect(await deleteOldLoginFailures(later)).toBe(1);
        });

        expect(await deleteOldLoginFailures(later)).toBe(1);
    });

    it('stay limited in number without a login waiting for a row in use', async () => {
        await db.$executeRaw`
            INSERT INTO "LoginFailureCount" (key, "forUser", "failedAt", waits, "expiresAt")
            SELECT 'made-up:' || i, false, '{}', 0, '2026-12-08T10:10:00' FROM generate_series(1, ${MAX_COUNTS_OF_NO_USER}::int) AS i`;

        await db.$transaction(async (tx) => {
            // The two that would be deleted first.
            await tx.$queryRaw`SELECT key FROM "LoginFailureCount" ORDER BY "expiresAt", key LIMIT 2 FOR UPDATE`;
            expect(await guess('peter')).toBe(INVALID_CREDENTIALS);
        });
        expect(await db.loginFailureCount.count()).toBe(MAX_COUNTS_OF_NO_USER + 2);

        await guess('peter');
        expect(await db.loginFailureCount.count()).toBe(MAX_COUNTS_OF_NO_USER);
    });

    it('stay limited in number, and made-up identifiers do not push out the count of a User', async () => {
        await createTestUser('jana', NOW, { password: PASSWORD });
        await failTimes(10, 'jana');
        await db.$executeRaw`
            INSERT INTO "LoginFailureCount" (key, "forUser", "failedAt", waits, "waitUntil", "expiresAt")
            SELECT 'made-up:' || i, false, '{}', 5, '2026-12-08T10:15:00', '2026-12-08T10:30:00'
            FROM generate_series(1, ${MAX_COUNTS_OF_NO_USER + 5}::int) AS i`;

        await guess('peter');

        expect(await db.loginFailureCount.count({ where: { forUser: false } })).toBe(MAX_COUNTS_OF_NO_USER);
        // The count of the typed username is gone, so the answer is that of a wrong password, but the User's own holds.
        expect(await outcomeOf('jana', PASSWORD)).toBe(INVALID_CREDENTIALS);
        expect(await outcomeOf('jana', PASSWORD, '2026-12-08T10:01:00')).toBe('ok');
    });
});
