import { withMissingTable } from './database';
import { captureLoginCall } from './server-functions';
import { expect, test } from './test';

/** Anything that names the database, the query or a file of the server. */
const INTERNALS = /prisma|postgres|invocation|database|relation|0x00|node_modules|\.mjs:/i;

test('a visitor sees nothing of an unexpected server error, and other sites cannot call the server', async ({ page, context }) => {
    const login = await captureLoginCall(page);
    await expect(page.getByTestId('form-error')).toBeVisible();

    expect(login.body).toContain('nobody');
    const failed = await (await login.replay({ body: login.failingBody })).text();
    expect(failed).toContain('Internal server error');
    expect(failed).not.toMatch(INTERNALS);

    const unknownText = await (await login.replay({ url: login.unknownUrl })).text();
    expect(unknownText).toContain('Internal server error');
    expect(unknownText).not.toContain('0'.repeat(64));

    // Another site's request is refused before it reaches the function.
    expect((await login.replay({ site: 'cross-site' })).status()).toBe(403);

    // A page rendered while the database fails.
    await withMissingTable('Session', async () => {
        const response = await context.request.get('/', { headers: { cookie: 'session=made-up' } });
        const html = await response.text();
        expect(response.status()).toBe(500);
        expect(html).toContain('Internal server error');
        expect(html).not.toMatch(INTERNALS);
    });
});
