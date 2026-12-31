import { lockUserRow, type LockedUserRow } from './user-lock.server';
import type { Prisma } from '../generated/prisma/client';

/** Thrown inside `retryWhenHashReplaced` when the stored hash is no longer the one the password was checked against. */
class PasswordHashReplaced extends Error {}

/**
 * Runs `action` again from the start for as long as it finds the User's stored hash replaced. `action` itself checks the
 * password, then acts on it in a transaction that locks the User with `lockCheckedUser`. The slow check runs before that
 * lock, so the hash may be replaced in between: by a new password, or by a login that hashed the same password again with
 * the current Argon2 parameters. Only checking the password again, outside the lock, tells them apart: one that is no
 * longer the User's is refused by `action`'s own check, and one that still is goes through.
 *
 * `action` does nothing before its transaction that must not happen twice, such as sending an email. It repeats only
 * when another call has replaced the hash, which a login does only while the parameters differ, so it does not go on forever.
 */
export async function retryWhenHashReplaced<T>(action: () => Promise<T>): Promise<T> {
    for (;;) {
        try {
            return await action();
        } catch (error) {
            if (!(error instanceof PasswordHashReplaced)) {
                throw error;
            }
        }
    }
}

/**
 * Locks the User like `lockUserRow`, inside `retryWhenHashReplaced`, and starts its action again unless their stored hash
 * is still `checkedHash`, the one the password was checked against. Returns null when the User is gone.
 */
export async function lockCheckedUser(tx: Prisma.TransactionClient, userId: string, checkedHash: string): Promise<LockedUserRow | null> {
    const user = await lockUserRow(tx, userId);
    if (user && user.passwordHash !== checkedHash) {
        throw new PasswordHashReplaced();
    }
    return user;
}
