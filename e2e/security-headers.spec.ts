import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { APIResponse, Response } from '@playwright/test';
import { withMissingTable } from './database';
import { solidPicture } from '../test/pictures';
import { expect, test } from './test';
import { registerUser, submitLogin } from './users';

/** What pages and the answers of server functions send. Playwright joins repeated headers, so this is the only one. */
const NEVER_KEPT = 'private, no-store';

/** Checks that a page has all its security headers and is never kept in a cache, and returns the nonce its scripts need. */
function expectPageHeaders(response: APIResponse | Response): string {
    const headers = response.headers();
    expect(headers['content-type']).toContain('text/html');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('same-origin');
    expect(headers['permissions-policy']).toBe('geolocation=(), camera=(), microphone=()');
    expect(headers['cache-control']).toBe(NEVER_KEPT);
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

test('answers of server functions are never kept in a cache, refusals and errors included', async ({ page }) => {
    const answer = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/_serverFn/'));
    await submitLogin(page, 'nobody');
    const refusal = await answer;
    expect(refusal.headers()['cache-control']).toBe(NEVER_KEPT);

    const { 'content-type': contentType, 'x-tsr-serverfn': serverFn } = await refusal.request().allHeaders();
    const post = (url: string, body: string, site = 'same-origin') =>
        page.request.post(url, {
            headers: { 'content-type': contentType, 'x-tsr-serverfn': serverFn, 'sec-fetch-site': site },
            data: body
        });
    const url = refusal.url();
    const body = refusal.request().postData()!;
    const answers = {
        // PostgreSQL refuses a null byte in a text.
        'unexpected error': await post(url, body.replace('nobody', 'no\\u0000body')),
        'unknown function': await post(url.replace(/[0-9a-f]{64}/, '0'.repeat(64)), body),
        'from another site': await post(url, body, 'cross-site'),
        'too large': await post(url, JSON.stringify('a'.repeat(2 * 1024 * 1024 + 1))),
        // TanStack Start decodes the path, so this is the same function.
        'percent-encoded': await post(url.replace('/_serverFn/', '/%5FserverFn/'), body)
    };
    for (const [name, response] of Object.entries(answers)) {
        expect(response.headers()['cache-control'], name).toBe(NEVER_KEPT);
    }
    expect(answers['from another site'].status()).toBe(403);
    expect(answers['too large'].status()).toBe(413);
});

test('Pictures, static files, the Export, uploads and the health check keep their own caching', async ({ page, baseURL }) => {
    // The first User becomes the Admin, who may export the cookbook.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    const script = page.waitForResponse((response) => /\/assets\/.*\.js$/.test(response.url()));
    await submitLogin(page, 'jana');
    await expect(page.getByTestId('recipes-empty')).toBeVisible();

    const upload = await page.request.post('/pictures', {
        multipart: { picture: { name: 'vyvar.png', mimeType: 'image/png', buffer: await solidPicture(1200, 900, 'png') } }
    });
    expect(upload.ok()).toBe(true);
    expect(upload.headers()['cache-control']).toBe('no-store');
    const { value } = (await upload.json()) as { value: { id: string } };
    const picture = await page.request.get(`/pictures/${value.id}/small`);
    expect(picture.status()).toBe(200);
    expect(picture.headers()['cache-control']).toBe('private, max-age=31536000, immutable');

    expect((await script).headers()['cache-control']).toBe('public, max-age=31536000, immutable');
    for (const file of ['/favicon.ico', '/icons/icon-32.png', '/site.webmanifest']) {
        const response = await page.request.get(file);
        expect(response.status(), file).toBe(200);
        expect(response.headers(), file).not.toHaveProperty('cache-control');
    }

    for (const response of [
        await page.request.get('/backup-export'),
        await page.request.post('/backup-import', { data: 'not a Backup' }),
        await page.request.get('/health')
    ]) {
        expect(response.headers()['cache-control'], response.url()).toBe('no-store');
    }
});

test('after logout, the Back button does not show the Profile page', async ({ page, baseURL }) => {
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await submitLogin(page, 'jana');
    await expect(page.getByTestId('recipes-empty')).toBeVisible();
    // Loads each page as a new document, so that Back loads the Profile page's address again, or takes it from the cache.
    await page.goto('/profile');
    await expect(page.getByTestId('profile')).toBeVisible();
    await page.goto('/');
    await expect(page.getByTestId('recipes-empty')).toBeVisible();
    await page.getByTestId('header_logout').click();
    await expect(page.getByTestId('login-identifier')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL('/login?redirect=%2F');
    await page.goBack();
    await expect(page).toHaveURL('/login?redirect=%2Fprofile');
    await expect(page.getByTestId('login-identifier')).toBeVisible();
    await expect(page.getByTestId('profile')).toHaveCount(0);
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
