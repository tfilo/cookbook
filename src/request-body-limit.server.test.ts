import { H3 } from 'nitro/h3';
import { describe, expect, it } from 'vitest';
import { limitRequestBody } from './request-body-limit.server';

/** 2 MB, the most the app reads for a server function. */
const LIMIT = 2 * 1024 * 1024;

/** Answers with the number of bytes read from the body, on every path. */
const app = new H3().use(limitRequestBody).post('/**', async (event) => (await event.req.arrayBuffer()).byteLength);

/** Posts `size` bytes to `path`, with a Content-Length or, as a chunked request, without one. */
function post(path: string, size: number, { chunked, declared = size }: { chunked: boolean; declared?: number | string }) {
    const body = new ReadableStream<Uint8Array>({
        start(controller) {
            for (let left = size; left > 0; left -= 64 * 1024) {
                controller.enqueue(new Uint8Array(Math.min(left, 64 * 1024)));
            }
            controller.close();
        }
    });
    const headers: HeadersInit = chunked ? {} : { 'content-length': String(declared) };
    return app.request(path, { method: 'POST', body, headers, duplex: 'half' } as RequestInit);
}

describe('limitRequestBody', () => {
    it.each([true, false])('lets a server function read a body of exactly 2 MB (chunked: %s)', async (chunked) => {
        const response = await post('/_serverFn/abc', LIMIT, { chunked });
        expect(response.status).toBe(200);
        expect(await response.text()).toBe(String(LIMIT));
    });

    it.each([true, false])('refuses a body one byte larger with 413 (chunked: %s)', async (chunked) => {
        expect((await post('/_serverFn/abc', LIMIT + 1, { chunked })).status).toBe(413);
    });

    it.each([10, 'abc', '-1', '1e1'])('refuses a larger body whose Content-Length says %s', async (declared) => {
        expect((await post('/_serverFn/abc', LIMIT + 1, { chunked: false, declared })).status).toBe(413);
    });

    // TanStack Start decodes the path before it looks for a server function.
    it.each(['/%5FserverFn/abc', '/_server%46n/abc', '/pictures/../_serverFn/abc', '/pictures/abc'])('covers %s too', async (path) => {
        expect((await post(path, LIMIT + 1, { chunked: true })).status).toBe(413);
    });

    it.each(['/pictures', '/backup-import'])('leaves %s to its own limit', async (path) => {
        expect((await post(path, LIMIT + 1, { chunked: false })).status).toBe(200);
        expect((await post(path, LIMIT + 1, { chunked: true })).status).toBe(200);
    });
});
