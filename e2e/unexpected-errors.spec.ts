import type { Page, Request } from '@playwright/test';
import { withRenamedTable } from './database';
import { expect, test } from './test';

/** Anything that names the database, the query or a file of the server. */
const INTERNALS = /prisma|postgres|invocation|database|relation|0x00|node_modules|\.mjs:/i;

/** Submits the login form and returns the server function request it made. */
async function submitLogin(page: Page): Promise<Request> {
    await page.goto('/login');
    await page.getByTestId('login-identifier').fill('nobody');
    await page.getByTestId('login-password').fill('Heslo-123456');
    const request = page.waitForRequest((candidate) => candidate.method() === 'POST' && candidate.url().includes('/_serverFn/'));
    await page.getByTestId('login-submit').click();
    return request;
}

test('a visitor sees nothing of an unexpected server error, and other sites cannot call the server', async ({ page, context }) => {
    const login = await submitLogin(page);
    await expect(page.getByTestId('form-error')).toBeVisible();
    const { 'content-type': contentType, 'x-tsr-serverfn': serverFn } = await login.allHeaders();
    const post = (body: string, site: string) =>
        context.request.post(login.url(), {
            headers: { 'content-type': contentType, 'x-tsr-serverfn': serverFn, 'sec-fetch-site': site },
            data: body
        });

    // PostgreSQL refuses a null byte in a text.
    const body = login.postData()!;
    expect(body).toContain('nobody');
    const failed = await (await post(body.replace('nobody', 'no\\u0000body'), 'same-origin')).text();
    expect(failed).toContain('Internal server error');
    expect(failed).not.toMatch(INTERNALS);

    // Validation and refusals still say what is wrong.
    expect(await (await post(body.replace('nobody', ''), 'same-origin')).text()).toContain('identifier');
    expect(await (await post(body, 'same-origin')).text()).toContain('INVALID_CREDENTIALS');

    // Another site's request is refused before it reaches the function.
    expect((await post(body, 'cross-site')).status()).toBe(403);

    // A page rendered while the database fails.
    await withRenamedTable('Session', async () => {
        const response = await context.request.get('/', { headers: { cookie: 'session=made-up' } });
        const html = await response.text();
        expect(response.status()).toBe(500);
        expect(html).toContain('Internal server error');
        expect(html).not.toMatch(INTERNALS);
    });
});
