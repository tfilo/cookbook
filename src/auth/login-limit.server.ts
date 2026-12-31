import { createHmac } from 'node:crypto';
import { addMinutes, secondsBetween } from '../calendar-date';
import { getEnv } from '../config/env.server';
import { fromDbDateTime, isReached, toDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import type { LoginFailureCount, Prisma } from '../generated/prisma/client';
import { AuthError, AuthErrorCode } from './auth.errors';

// The limit on guessing the password of one User from many addresses, which the proxy's limit per address does not stop.
//
// Every attempt is counted twice: for the identifier as typed, and for the User it belongs to. Only the first count is
// ever told to the visitor (LOGIN_LIMITED), and failures add to it in the same way for an identifier nobody has. The
// second one joins a User's username and email, and is the one that protects the User. When only that one is reached,
// the login is refused as a wrong password, after the same work: "try again later" would reveal that the two belong
// together. An unknown identifier gets a second count too, so that it costs the same.
//
// A successful login or a new password clears the User's count and those of their username and email. Accepted: a
// stranger who is guessing at that moment can notice that the counts were cleared, so that the User exists and that the
// two identifiers belong together. That follows from the rule that success clears the count.

/** The limit is reached when this many logins have failed within FAILURE_WINDOW_MINUTES. */
const FAILURES_ALLOWED = 10;
const FAILURE_WINDOW_MINUTES = 15;

/** The first wait takes 1 minute, and each further failure doubles it up to this many. */
const LONGEST_WAIT_MINUTES = 15;

/**
 * How many counts that belong to no User are kept, two for each typed identifier. Those that would expire first are
 * deleted above it. The counts of Users are not among them, so made-up identifiers cannot push those out.
 */
export const MAX_COUNTS_OF_NO_USER = 20_000;

/** A login that has been counted as failed in advance, before its password is checked. */
export type LoginAttempt = {
    /** The User the attempt is counted for: the only one it may log in. */
    userId: string | undefined;
    /** Whether to refuse it as a wrong password, whatever the password, because its User's limit is reached. */
    refused: boolean;
    /** When the wait ends that this attempt starts if it fails, for either count (the later one), or null when it starts none. */
    startsWaitUntil: string | null;
};

const userKey = (userId: string) => `user:${userId}`;

/** A keyed hash, so whoever reads the database cannot find out what was typed by hashing likely emails or passwords. */
function identifierKey(kind: 'typed' | 'unknown', identifier: string): string {
    const hash = createHmac('sha256', getEnv().passwordHashing.pepper).update(`login:${identifier.toLowerCase()}`).digest('hex');
    return `${kind}:${hash}`;
}

/** Lets one transaction at a time work with these counts, including those not stored yet. In one order, so none deadlock. */
async function lockCounts(tx: Prisma.TransactionClient, keys: string[]): Promise<void> {
    for (const key of [...keys].sort()) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cookbook:login:${key}`}, 0))`;
    }
}

type Count = Pick<LoginFailureCount, 'failedAt' | 'waits' | 'waitUntil'>;

const isWaiting = (count: Count | undefined, now: string) => !!count?.waitUntil && !isReached(count.waitUntil, now);

/** The count after one more failure at `now`, which is not during a wait. */
function addFailure(count: Count | undefined, now: string) {
    const failedAt = [...(count?.failedAt ?? []).map(fromDbDateTime), now].filter(
        (at) => secondsBetween(at, now) < FAILURE_WINDOW_MINUTES * 60
    );
    const earlierWaits = count?.waits ?? 0;
    if (earlierWaits === 0 && failedAt.length < FAILURES_ALLOWED) {
        return { failedAt: failedAt.map(toDbDateTime), waits: 0, waitUntil: null, expiresAt: expiryAfter(now) };
    }
    const waitUntil = addMinutes(now, Math.min(2 ** earlierWaits, LONGEST_WAIT_MINUTES));
    return { failedAt: [], waits: earlierWaits + 1, waitUntil: toDbDateTime(waitUntil), expiresAt: expiryAfter(waitUntil) };
}

async function storeCount(
    tx: Prisma.TransactionClient,
    key: string,
    forUser: boolean,
    count: ReturnType<typeof addFailure>
): Promise<void> {
    await tx.loginFailureCount.upsert({ where: { key }, create: { key, forUser, ...count }, update: count });
}

/** The later end of the waits these counts have just started, or null when they started none. */
function latestWaitEnd(...counts: Count[]): string | null {
    const ends = counts.flatMap(({ waitUntil }) => (waitUntil ? [fromDbDateTime(waitUntil)] : []));
    return ends.sort().at(-1) ?? null;
}

/** When a count means nothing any more, if nothing fails after `moment`: its last failure, or the end of its wait. */
const expiryAfter = (moment: string) => toDbDateTime(addMinutes(moment, FAILURE_WINDOW_MINUTES));

/**
 * Counts a login as failed before its password is checked, so simultaneous attempts cannot get past the limit while
 * the slow check of the others runs. `clearLoginFailures` takes it back when the login succeeds. No lock or connection
 * is held after this returns.
 * Throws LOGIN_LIMITED during the wait of the typed identifier. An attempt refused during a wait is not counted by the
 * count that refused it, so it does not make the wait longer.
 */
export async function reserveLoginAttempt(identifier: string, userId: string | undefined, now: string): Promise<LoginAttempt> {
    const typedKey = identifierKey('typed', identifier);
    const ownerKey = userId === undefined ? identifierKey('unknown', identifier) : userKey(userId);

    const attempt = await db.$transaction(async (tx) => {
        await lockCounts(tx, [typedKey, ownerKey]);
        const stored = await tx.loginFailureCount.findMany({
            where: { key: { in: [typedKey, ownerKey] }, expiresAt: { gt: toDbDateTime(now) } }
        });
        const typed = stored.find(({ key }) => key === typedKey);
        const owner = stored.find(({ key }) => key === ownerKey);
        if (isWaiting(typed, now)) {
            throw new AuthError(AuthErrorCode.LOGIN_LIMITED);
        }
        const typedAfter = addFailure(typed, now);
        await storeCount(tx, typedKey, false, typedAfter);
        if (owner && isWaiting(owner, now)) {
            // Written unchanged, so that this takes as long as counting a failure.
            await tx.loginFailureCount.upsert({ where: { key: ownerKey }, create: owner, update: { waits: owner.waits } });
            return { userId, refused: true, startsWaitUntil: latestWaitEnd(typedAfter) };
        }
        const ownerAfter = addFailure(owner, now);
        await storeCount(tx, ownerKey, userId !== undefined, ownerAfter);
        return { userId, refused: false, startsWaitUntil: latestWaitEnd(typedAfter, ownerAfter) };
    });
    await deleteExcessCountsOfNoUser();
    return attempt;
}

/**
 * Logs that a failed attempt has started a wait, of either count: at most one line for each attempt, and none for those
 * refused with LOGIN_LIMITED. It does not repeat what was typed, which may be a password in the wrong field, or made up to forge lines of the log.
 */
export function logReachedLimit({ userId, startsWaitUntil }: LoginAttempt): void {
    if (startsWaitUntil !== null) {
        const whose = userId === undefined ? 'an unknown username or email' : `User ${userId}`;
        console.warn(`Too many failed logins of ${whose}: refused until ${startsWaitUntil}`);
    }
}

/**
 * Forgets a User's failed logins, under their username and their email: they have logged in or have a new password.
 * The caller holds the lock on the User's row (`lockUserRow`); these counts are locked after it.
 */
export async function clearLoginFailures(
    tx: Prisma.TransactionClient,
    user: { id: string; username: string; email: string }
): Promise<void> {
    const keys = [userKey(user.id), identifierKey('typed', user.username), identifierKey('typed', user.email)];
    await lockCounts(tx, keys);
    await tx.loginFailureCount.deleteMany({ where: { key: { in: keys } } });
}

/** Keeps the MAX_COUNTS_OF_NO_USER counts of no User that expire last. Rows in use are skipped, so this never waits or deadlocks. */
async function deleteExcessCountsOfNoUser(): Promise<void> {
    await db.$executeRaw`
        DELETE FROM "LoginFailureCount" WHERE key IN (
            SELECT key FROM "LoginFailureCount"
            WHERE NOT "forUser" AND ("expiresAt", key) <= (
                SELECT "expiresAt", key FROM "LoginFailureCount" WHERE NOT "forUser"
                ORDER BY "expiresAt" DESC, key DESC OFFSET ${MAX_COUNTS_OF_NO_USER} LIMIT 1
            )
            FOR UPDATE SKIP LOCKED
        )`;
}

/**
 * Deletes the counts of failed logins that mean nothing any more at `now`. Returns how many were deleted. Rows in use are
 * skipped and left for the next run, so this never waits for a login or deadlocks with one.
 */
export async function deleteOldLoginFailures(now: string): Promise<number> {
    return db.$executeRaw`
        DELETE FROM "LoginFailureCount" WHERE key IN (
            SELECT key FROM "LoginFailureCount" WHERE "expiresAt" <= ${now}::timestamp FOR UPDATE SKIP LOCKED
        )`;
}
