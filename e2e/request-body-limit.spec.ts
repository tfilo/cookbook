import { request as httpRequest } from 'node:http';
import type { Page } from '@playwright/test';
import { expect, test } from './test';
import { submitLogin } from './users';

const TOO_LARGE = 2 * 1024 * 1024 + 1;

/** Opens the login page, submits it and returns the address of the server function it called. */
async function loginFunctionUrl(page: Page): Promise<string> {
    const answer = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/_serverFn/'));
    await submitLogin(page, 'nobody');
    return (await answer).url();
}

/** Posts `body` without a cookie and returns the status; without a Content-Length when `chunked`, which Playwright cannot do. */
function post(url: string, contentType: string, body: Buffer, chunked: boolean): Promise<number> {
    return new Promise((resolve, reject) => {
        const headers = {
            'content-type': contentType,
            'x-tsr-serverfn': 'true',
            'sec-fetch-site': 'same-origin',
            ...(chunked ? { 'transfer-encoding': 'chunked' } : { 'content-length': body.byteLength })
        };
        const request = httpRequest(url, { method: 'POST', headers }, (response) => {
            response.resume();
            resolve(response.statusCode!);
        });
        request.on('error', reject);
        request.end(body);
    });
}

test('a server function refuses a body over 2 MB, whatever its type and with or without a Content-Length', async ({ page }) => {
    const url = await loginFunctionUrl(page);
    const text = 'a'.repeat(TOO_LARGE);
    const bodies = {
        'application/json': JSON.stringify(text),
        'multipart/form-data; boundary=x': `--x\r\nContent-Disposition: form-data; name="a"\r\n\r\n${text}\r\n--x--\r\n`,
        'application/x-www-form-urlencoded': `a=${text}`
    };
    for (const [contentType, body] of Object.entries(bodies)) {
        for (const chunked of [false, true]) {
            expect(await post(url, contentType, Buffer.from(body), chunked), `${contentType}, chunked: ${chunked}`).toBe(413);
        }
    }
    // TanStack Start decodes the path, so this is the same function.
    const encoded = url.replace('/_serverFn/', '/%5FserverFn/');
    expect(await post(encoded, 'application/json', Buffer.from(bodies['application/json']), true)).toBe(413);
});
