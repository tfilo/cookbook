import { describe, expect, it } from 'vitest';
import { sourceLink } from './source-link';

describe('sourceLink', () => {
    it.each([
        ['http://example.com/gulas', 'http://example.com/gulas'],
        ['https://example.com/gulas?porcie=4#postup', 'https://example.com/gulas?porcie=4#postup'],
        ['HTTPS://EXAMPLE.COM/Gulas', 'HTTPS://EXAMPLE.COM/Gulas'],
        ['Http://example.com', 'Http://example.com'],
        ['  https://example.com/gulas  ', 'https://example.com/gulas']
    ])('links %j to %j', (source, href) => {
        expect(sourceLink(source)).toBe(href);
    });

    it.each([
        ['javascript:alert(1)'],
        ['JavaScript://example.com/%0Aalert(1)'],
        ['ftp://example.com/gulas.txt'],
        ['data:text/html,<script>alert(1)</script>'],
        ['example.com/gulas'],
        ['babka Mária'],
        ['Kuchárka, strana 12, https://example.com/gulas'],
        ['see https://example.com'],
        ['https://'],
        ['http://exa mple.com'],
        ['https//example.com'],
        ['http:/example.com'],
        ['']
    ])('keeps %j as plain text', (source) => {
        expect(sourceLink(source)).toBeNull();
    });
});
