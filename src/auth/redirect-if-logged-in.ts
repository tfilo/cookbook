import { redirect } from '@tanstack/react-router';
import type { SessionUser } from './auth.types';

/**
 * The `beforeLoad` of a page only for visitors who are not logged in, such as login or Registration: a logged-in User
 * is sent to the home page instead.
 */
export function redirectIfLoggedIn({ context }: { context: { user: SessionUser | null } }): void {
    if (context.user) {
        throw redirect({ to: '/' });
    }
}
