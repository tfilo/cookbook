import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getEnv } from '../config/env.server';

const argon2Async = promisify(argon2);

const TAG_LENGTH = 32;
const SALT_BYTES = 16;

// Stored in the PHC string format, e.g. `$argon2id$v=19$m=65536,t=3,p=1$<salt>$<hash>` (base64 without padding),
// so the parameters (ARGON2_MEMORY, ARGON2_PASSES, ARGON2_PARALLELISM) can be raised later without breaking existing
// hashes. The pepper (PASSWORD_PEPPER) is passed as argon2's secret and is never stored.
const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

const toBase64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

/** Hashes a password with argon2id, a random salt, the pepper and the configured parameters. */
export async function hashPassword(password: string): Promise<string> {
    const { pepper, memory, passes, parallelism } = getEnv().passwordHashing;
    const salt = randomBytes(SALT_BYTES);
    const hash = await argon2Async('argon2id', {
        message: password,
        nonce: salt,
        secret: pepper,
        memory,
        passes,
        parallelism,
        tagLength: TAG_LENGTH
    });
    return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${toBase64(salt)}$${toBase64(hash)}`;
}

/** The parts of a stored hash, or null when it is malformed. */
function parseHash(storedHash: string) {
    const match = PHC.exec(storedHash);
    if (!match) {
        return null;
    }
    const [, memory, passes, parallelism, salt, hash] = match;
    return {
        memory: Number(memory),
        passes: Number(passes),
        parallelism: Number(parallelism),
        salt: Buffer.from(salt, 'base64'),
        hash: Buffer.from(hash, 'base64')
    };
}

/**
 * Checks a password against a stored hash in constant time, with the parameters stored in the hash and the current
 * pepper. A malformed hash never matches.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
    const stored = parseHash(storedHash);
    if (!stored) {
        return false;
    }
    const actual = await argon2Async('argon2id', {
        message: password,
        nonce: stored.salt,
        secret: getEnv().passwordHashing.pepper,
        memory: stored.memory,
        passes: stored.passes,
        parallelism: stored.parallelism,
        tagLength: stored.hash.length
    });
    return timingSafeEqual(actual, stored.hash);
}

/** Whether a stored hash was made with the configured parameters. If not, the next login replaces it. */
export function hasCurrentParameters(storedHash: string): boolean {
    const { memory, passes, parallelism } = getEnv().passwordHashing;
    const stored = parseHash(storedHash);
    return stored?.memory === memory && stored.passes === passes && stored.parallelism === parallelism;
}

// A hash of a random password, checked when a login names no existing user,
// so the answer takes as long as for a real user and does not reveal which usernames exist.
let dummyHash: Promise<string> | undefined;

/** Spends the same time as `verifyPassword` for a hash with the current parameters and always fails. */
export async function verifyAgainstDummyHash(password: string): Promise<false> {
    dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
    await verifyPassword(password, await dummyHash);
    return false;
}
