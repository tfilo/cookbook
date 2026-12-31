// The security headers the app sends. Strict-Transport-Security is not one of them: it belongs to the reverse proxy,
// which terminates HTTPS.

/** Sent with every response, static files included, unlike the Content-Security-Policy, which only pages have. */
export const COMMON_SECURITY_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    // Password and verification links carry a token in the address.
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'geolocation=(), camera=(), microphone=()'
};

/**
 * The Cache-Control of every page and every answer of a server function: they can hold a User's data, so neither a
 * browser nor a proxy may keep them.
 */
export const NEVER_KEPT = 'private, no-store';

/** Whether the path is a server function's. TanStack Start decodes a path before it looks for one, so this does too. */
function isServerFunctionPath(pathname: string): boolean {
    try {
        return decodeURIComponent(pathname).startsWith('/_serverFn/');
    } catch {
        // Malformed, so no static file or Picture has this path: never keeping the answer is the safe choice.
        return true;
    }
}

/**
 * Whether the answer to a request for `pathname`, with this Content-Type, is sent with NEVER_KEPT. Everything else
 * (static files, Pictures, the Export, uploads, `/health`) has a Cache-Control of its own, or none.
 */
export function isNeverKept(pathname: string, contentType: string | null): boolean {
    return /^text\/html\b/i.test(contentType ?? '') || isServerFunctionPath(pathname);
}

/** The Content-Security-Policy of a page whose inline scripts have the nonce `nonce`. */
export function contentSecurityPolicy(nonce: string): string {
    return [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}'`,
        // The toast library adds a style element to the page.
        "style-src 'self' 'unsafe-inline'",
        // tope-ui's Card shows a data: image when a Recipe has no Picture.
        "img-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'"
    ].join('; ');
}
