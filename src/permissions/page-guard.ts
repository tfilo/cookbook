import { redirect } from '@tanstack/react-router';
import type { Actor } from './permissions';

/**
 * A route's `beforeLoad` that sends a User who cannot use the page back to Recepty, for example
 * `beforeLoad: onlyFor(canManageTags)`. It guards the page only: each server function checks the same permission itself.
 */
export function onlyFor(can: (actor: Pick<Actor, 'role'>) => boolean) {
    return ({ context }: { context: { user: Pick<Actor, 'role'> } }): void => {
        if (!can(context.user)) {
            throw redirect({ to: '/' });
        }
    };
}
