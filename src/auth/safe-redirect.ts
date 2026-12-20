const PLACEHOLDER_ORIGIN = 'http://cookbook.invalid';

/**
 * The page to open after login: the `redirect` search parameter when it is a path on this site, otherwise Recepty.
 * A browser reads `//host`, `/\host` and paths with tabs or newlines as other sites, so the path is resolved the
 * way a browser would and kept only when it stays on the same origin.
 */
export function safeRedirect(target: string | undefined): string {
    if (!target?.startsWith('/')) {
        return '/';
    }
    try {
        return new URL(target, PLACEHOLDER_ORIGIN).origin === PLACEHOLDER_ORIGIN ? target : '/';
    } catch {
        return '/';
    }
}
