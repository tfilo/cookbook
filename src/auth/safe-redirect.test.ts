import { describe, expect, it } from 'vitest';
import { safeRedirect } from './safe-redirect';

describe('safeRedirect', () => {
    it.each(['/', '/users', '/profile?tab=email#top'])('keeps the same-site path %s', (target) => {
        expect(safeRedirect(target)).toBe(target);
    });

    it.each([
        undefined,
        '',
        'users',
        'https://evil.example/',
        '//evil.example/',
        '/\\evil.example/',
        '/\t/evil.example/',
        'javascript:alert(1)',
        ' /users'
    ])('falls back to Recepty for %j', (target) => {
        expect(safeRedirect(target)).toBe('/');
    });
});
