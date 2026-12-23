// The security headers the app sends. Strict-Transport-Security is not one of them: it belongs to the reverse proxy,
// which terminates HTTPS.

/** Sent with every response, static files included, unlike the Content-Security-Policy, which only pages have. */
export const COMMON_SECURITY_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    // Password and verification links carry a token in the address.
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'geolocation=(), camera=(), microphone=()'
};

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
