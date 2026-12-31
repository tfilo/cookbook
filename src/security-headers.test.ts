import { describe, expect, it } from 'vitest';
import { isNeverKept } from './security-headers';

describe('isNeverKept', () => {
    it.each(['text/html', 'text/html; charset=utf-8', 'Text/HTML;charset=utf-8'])('covers a page sent as %s', (contentType) => {
        expect(isNeverKept('/profile', contentType)).toBe(true);
    });

    it.each(['/_serverFn/abc', '/%5FserverFn/abc', '/_server%46n/abc', '/_serverFn%2Fabc'])(
        'covers a server function at %s, whatever it answers',
        (pathname) => {
            expect(isNeverKept(pathname, 'application/json')).toBe(true);
            expect(isNeverKept(pathname, null)).toBe(true);
        }
    );

    it.each(['/_serverFn/%', '/%5FserverFn/%zz', '/%ff'])('covers the malformed path %s', (pathname) => {
        expect(isNeverKept(pathname, 'application/json')).toBe(true);
    });

    it.each([
        ['/assets/index-abc.js', 'text/javascript; charset=utf-8'],
        ['/site.webmanifest', 'application/manifest+json'],
        ['/pictures/00000000-0000-0000-0000-000000000000/small', 'image/webp'],
        ['/pictures', 'application/json'],
        ['/backup-export', 'application/zip'],
        ['/health', 'text/plain; charset=utf-8'],
        ['/assets/_serverFn/abc.js', 'text/javascript'],
        ['/favicon.ico', null]
    ])('leaves %s (%s) alone', (pathname, contentType) => {
        expect(isNeverKept(pathname, contentType)).toBe(false);
    });
});
