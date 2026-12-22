import type { SessionUser } from './auth/auth.types';
import { readSession } from './auth/session-cookie.server';

/**
 * The outcome of a server function a page calls: its value, or the domain error code saying why it was refused. A
 * refusal may carry `details` the page needs for its message, such as how many Recipes use what it refuses to delete.
 */
export type ActionResult<T, E extends string, D = never> = { ok: true; value: T } | { ok: false; error: E; details?: D };

/**
 * Runs a service call inside a server function, returning a domain refusal (recognised by `isRefusal`) as a result,
 * so the page can translate it. `detailsOf` picks what else the page needs to know about the refusal. Any other error
 * is let through.
 */
export async function toResult<T, R extends { code: string }, D = never>(
    isRefusal: (error: unknown) => error is R,
    action: () => Promise<T>,
    detailsOf?: (refusal: R) => D | undefined
): Promise<ActionResult<T, R['code'], D>> {
    try {
        return { ok: true, value: await action() };
    } catch (error) {
        if (isRefusal(error)) {
            const details = detailsOf?.(error);
            return details === undefined ? { ok: false, error: error.code } : { ok: false, error: error.code, details };
        }
        throw error;
    }
}

/**
 * Runs `act` for the logged-in User inside a server function, like `toResult`. A request without a session is refused
 * with the error `makeRefusal` makes, the module's UNAUTHENTICATED. `act` is also given the session cookie's token, for
 * a change that keeps this session and ends the others.
 */
export function runForActor<T, R extends { code: string }, D = never>(
    isRefusal: (error: unknown) => error is R,
    makeRefusal: () => R,
    act: (actor: SessionUser, sessionToken: string) => Promise<T>,
    detailsOf?: (refusal: R) => D | undefined
): Promise<ActionResult<T, R['code'], D>> {
    return toResult(
        isRefusal,
        async () => {
            const session = await readSession();
            if (!session) {
                throw makeRefusal();
            }
            return act(session.user, session.token);
        },
        detailsOf
    );
}
