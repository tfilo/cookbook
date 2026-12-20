import { describe, expect, it } from 'vitest';
import { errorKeyFor } from './error-key';

describe('errorKeyFor', () => {
    const errorKey = errorKeyFor<'LAST_ADMIN'>('users');

    it('puts a domain code under the errors of the module', () => {
        expect(errorKey('LAST_ADMIN')).toBe('users.errors.LAST_ADMIN');
    });

    it('puts an unexpected failure there too', () => {
        expect(errorKey('UNEXPECTED')).toBe('users.errors.UNEXPECTED');
    });

    it('accepts no other code', () => {
        // @ts-expect-error a code of another module fails the typecheck
        errorKey('WRONG_PASSWORD');
    });
});
