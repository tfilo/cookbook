import { assertBodySize, defineMiddleware } from 'nitro/h3';

/**
 * The largest request body the app reads, in bytes, except on OWN_LIMIT_PATHS. A Recipe with every field at its limit is
 * about 0.8 MB as sent when every letter is accented, and 1.4 MB when every character is a quote, which is sent escaped.
 * nginx has the same limit for `/_serverFn/` (README).
 */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/** The routes that take a file: each checks the session and the size itself before it reads the body. */
const OWN_LIMIT_PATHS: ReadonlySet<string> = new Set(['/pictures', '/backup-import']);

/**
 * Refuses a request body over MAX_BODY_BYTES with 413: at once when its Content-Length says so, otherwise as soon as
 * that many bytes have arrived. TanStack Start reads the body of a server function without any limit, before it checks
 * anything. The limit covers every other path too, because `/_serverFn/` can also be written percent-encoded.
 */
export const limitRequestBody = defineMiddleware((event) => {
    if (!OWN_LIMIT_PATHS.has(event.url.pathname)) {
        assertBodySize(event, MAX_BODY_BYTES);
    }
});
