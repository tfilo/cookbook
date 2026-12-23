import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { APIResponse, Response } from '@playwright/test';
import { withMissingTable } from './database';
import { expect, test } from './test';
import { registerUser, submitLogin } from './users';

/** Checks that a page has all four security headers, and returns the nonce its scripts need. */
function expectPageHeaders(response: APIResponse | Response): string {
    const headers = response.headers();
    expect(headers['content-type']).toContain('text/html');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('same-origin');
    expect(headers['permissions-policy']).toBe('geolocation=(), camera=(), microphone=()');
    const policy = headers['content-security-policy'];
    expect(policy).toContain("frame-ancestors 'none'");
    const scripts = /script-src ([^;]*)/.exec(policy)![1];
    expect(scripts).not.toContain('unsafe-inline');
    return /'nonce-([^']{22,})'/.exec(scripts)![1];
}

test('every page has the security headers, with a new nonce each time', async ({ page, baseURL }) => {
    const nonces = [
        expectPageHeaders(await page.request.get('/login')),
        expectPageHeaders(await page.request.get('/login')),
        expectPageHeaders(await page.request.get('/no-such-page'))
    ];
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await submitLogin(page, 'jana');
    await expect(page.getByTestId('recipes-empty')).toBeVisible();
    nonces.push(expectPageHeaders((await page.reload())!));

    // A page rendered while the database fails.
    await withMissingTable('Session', async () => {
        const failed = await page.request.get('/', { headers: { cookie: 'session=made-up' } });
        expect(failed.status()).toBe(500);
        nonces.push(expectPageHeaders(failed));
    });
    expect(new Set(nonces).size).toBe(nonces.length);
});

test('static files, Pictures and server functions forbid guessing the content type', async ({ page }) => {
    const answer = page.waitForResponse((response) => response.url().includes('/_serverFn/'));
    const script = page.waitForResponse((response) => /\/assets\/.*\.js$/.test(response.url()));
    await submitLogin(page, 'nobody');
    const responses = [
        await script,
        await answer,
        await page.request.get('/favicon.ico'),
        await page.request.get('/assets/no-such-file.js'),
        await page.request.get('/pictures/00000000-0000-0000-0000-000000000000/small')
    ];
    for (const response of responses) {
        expect(response.headers()['x-content-type-options'], response.url()).toBe('nosniff');
    }
});

test.describe('in a frame', () => {
    // Refusing the frame is a policy violation.
    test.use({ expectedViolation: /frame-ancestors/ });

    test('another site cannot show the app in a frame', async ({ page, baseURL }) => {
        // Another port is another origin to frame-ancestors.
        const site = createServer((_, response) => {
            response.setHeader('content-type', 'text/html');
            response.end(`<iframe src="${baseURL}/login"></iframe>`);
        });
        await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
        try {
            const refused = page.waitForEvent('console', (message) => message.text().includes('frame-ancestors'));
            await page.goto(`http://127.0.0.1:${(site.address() as AddressInfo).port}/`);
            await refused;
            await expect(page.frameLocator('iframe').getByTestId('login-identifier')).toHaveCount(0);
        } finally {
            site.close();
        }
    });
});
