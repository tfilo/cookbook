import { request as httpRequest } from 'node:http';
import { captureLoginCall, TOO_LARGE } from './server-functions';
import { expect, test } from './test';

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
    const { url, encodedUrl } = await captureLoginCall(page);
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
    expect(await post(encodedUrl, 'application/json', Buffer.from(bodies['application/json']), true)).toBe(413);
});
