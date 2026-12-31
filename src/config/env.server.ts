import { z } from 'zod';

/** The app's whole configuration, read from environment variables in one place. */
export type Env = {
    databaseUrl: string;
    registrationEnabled: boolean;
    /** Public base URL used to build links in emails, without a trailing slash. */
    appUrl: string;
    smtp: {
        host: string;
        port: number;
        user: string | undefined;
        password: string | undefined;
        from: string;
        /** Whether a connection that cannot be encrypted fails, instead of sending the email unencrypted. */
        requireTls: boolean;
    };
    uploadDir: string;
    /** The largest Backup the Import reads, in MB (1024 × 1024 bytes): the ZIP itself, and what is unpacked from it. */
    backupMaxMb: number;
    /** The local wall-clock time `HH:mm` the daily New recipes notification is sent at (ADR-0001). */
    newRecipesNotificationTime: string;
    /** How new password hashes are made. A stored hash keeps the parameters it was made with; the pepper is never stored. */
    passwordHashing: {
        /**
         * Passed to argon2id as its secret when hashing and verifying. Changing it makes every stored password stop matching.
         * Also keys the hash that failed logins are grouped by (login-limit.server.ts).
         */
        pepper: string;
        /** Memory cost in KiB. */
        memory: number;
        passes: number;
        parallelism: number;
    };
};

/** An empty value counts as not set, so `SMTP_USER=` in an .env file means "no authentication". */
const optionalString = z
    .string()
    .optional()
    .transform((value) => (value === '' ? undefined : value));

/** Exactly `true` or `false`. */
const strictBoolean = z.stringbool({ truthy: ['true'], falsy: ['false'], case: 'sensitive', error: 'Expected true or false' });

/** A whole number from 1 to `max`, written in digits only. */
function positiveInteger(message: string, max: number) {
    return z.string(message).regex(/^\d+$/, message).transform(Number).pipe(z.number().int().min(1, message).max(max, message));
}

/** Like `positiveInteger`, or `fallback` when the variable is unset or empty. */
function optionalPositiveInteger(fallback: number, message: string, max: number) {
    return optionalString.pipe(positiveInteger(message, max).default(fallback));
}

// The limits node:crypto's argon2 accepts.
const ARGON2_MAX = 2 ** 32 - 1;
const ARGON2_MAX_PARALLELISM = 2 ** 24 - 1;
/** Shorter peppers are too easy to guess; `openssl rand -base64 32` makes a 44-character one. */
const MIN_PEPPER_LENGTH = 32;

/** A time of day `HH:mm`, from 00:00 to 23:59. */
const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The largest TCP port. */
const MAX_PORT = 65_535;

/** The largest value BACKUP_MAX_MB takes. */
const BACKUP_MAX_MB_LIMIT = 10_000;

const envSchema = z
    .object({
        DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'Expected a valid URL starting with postgres:// or postgresql://' }),
        REGISTRATION_ENABLED: strictBoolean,
        APP_URL: z
            .url({ protocol: /^https?$/, error: 'Expected a valid URL starting with http:// or https://' })
            .transform((value) => value.replace(/\/+$/, '')),
        SMTP_HOST: z.string().min(1),
        SMTP_PORT: positiveInteger(`Expected a whole number from 1 to ${MAX_PORT}`, MAX_PORT),
        SMTP_USER: optionalString,
        SMTP_PASSWORD: optionalString,
        SMTP_FROM: z.string().min(1),
        SMTP_REQUIRE_TLS: optionalString.pipe(strictBoolean.default(true)),
        UPLOAD_DIR: z.string().min(1),
        BACKUP_MAX_MB: optionalPositiveInteger(500, `Expected a whole number of MB from 1 to ${BACKUP_MAX_MB_LIMIT}`, BACKUP_MAX_MB_LIMIT),
        NEW_RECIPES_NOTIFICATION_TIME: optionalString.pipe(
            z.string().regex(TIME_OF_DAY, 'Expected a time of day as HH:mm, from 00:00 to 23:59').default('18:00')
        ),
        PASSWORD_PEPPER: z.string().min(MIN_PEPPER_LENGTH, `Expected at least ${MIN_PEPPER_LENGTH} characters`),
        ARGON2_MEMORY: optionalPositiveInteger(65_536, `Expected a whole number of KiB from 1 to ${ARGON2_MAX}`, ARGON2_MAX),
        ARGON2_PASSES: optionalPositiveInteger(3, `Expected a whole number from 1 to ${ARGON2_MAX}`, ARGON2_MAX),
        ARGON2_PARALLELISM: optionalPositiveInteger(
            1,
            `Expected a whole number from 1 to ${ARGON2_MAX_PARALLELISM}`,
            ARGON2_MAX_PARALLELISM
        )
    })
    .refine((value) => (value.SMTP_USER === undefined) === (value.SMTP_PASSWORD === undefined), {
        error: 'SMTP_USER and SMTP_PASSWORD must be set together, or both left empty',
        path: ['SMTP_PASSWORD']
    })
    .refine((value) => value.ARGON2_MEMORY >= 8 * value.ARGON2_PARALLELISM, {
        error: 'ARGON2_MEMORY must be at least 8 KiB for each lane of ARGON2_PARALLELISM',
        path: ['ARGON2_MEMORY']
    });

/**
 * Validates raw environment variables. Throws one error that lists every missing or invalid variable.
 * The SMTP_USER/SMTP_PASSWORD pairing and the ARGON2_MEMORY/ARGON2_PARALLELISM minimum are checked only once every
 * variable is valid on its own.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
    const result = envSchema.safeParse(source);
    if (!result.success) {
        throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
    }
    const parsed = result.data;
    return {
        databaseUrl: parsed.DATABASE_URL,
        registrationEnabled: parsed.REGISTRATION_ENABLED,
        appUrl: parsed.APP_URL,
        smtp: {
            host: parsed.SMTP_HOST,
            port: parsed.SMTP_PORT,
            user: parsed.SMTP_USER,
            password: parsed.SMTP_PASSWORD,
            from: parsed.SMTP_FROM,
            requireTls: parsed.SMTP_REQUIRE_TLS
        },
        uploadDir: parsed.UPLOAD_DIR,
        backupMaxMb: parsed.BACKUP_MAX_MB,
        newRecipesNotificationTime: parsed.NEW_RECIPES_NOTIFICATION_TIME,
        passwordHashing: {
            pepper: parsed.PASSWORD_PEPPER,
            memory: parsed.ARGON2_MEMORY,
            passes: parsed.ARGON2_PASSES,
            parallelism: parsed.ARGON2_PARALLELISM
        }
    };
}

let cached: Env | undefined;

/** The validated configuration of the running process, parsed from `process.env` on first use. */
export function getEnv(): Env {
    cached ??= parseEnv(process.env);
    return cached;
}
