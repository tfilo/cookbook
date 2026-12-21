import { isRedirect } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { Role } from '../generated/prisma/enums';
import { onlyFor } from './page-guard';
import { canManageTags } from './permissions';

/** Runs the guard for a User with this Role and returns what it threw, or undefined when it let them in. */
function guard(role: Role): unknown {
    try {
        onlyFor(canManageTags)({ context: { user: { role } } });
        return undefined;
    } catch (error) {
        return error;
    }
}

describe('onlyFor', () => {
    it('lets in a User who can use the page', () => {
        expect(guard(Role.ADMIN)).toBeUndefined();
    });

    it.each([Role.CREATOR, Role.VIEWER])('sends a %s who cannot use the page to Recepty', (role) => {
        const thrown = guard(role);

        expect(isRedirect(thrown)).toBe(true);
        expect(isRedirect(thrown) && thrown.options.to).toBe('/');
    });
});
