import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadPicture } from './picture-upload';

const FILE = new File(['picture'], 'polievka.png', { type: 'image/png' });

/** Makes the next fetch answer `response`. */
function answer(response: Response) {
    vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(response))
    );
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('uploadPicture', () => {
    it('posts the file as the form field picture and returns the stored id', async () => {
        answer(Response.json({ ok: true, value: { id: 'abc' } }));

        expect(await uploadPicture(FILE)).toEqual({ ok: true, value: { id: 'abc' } });
        const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
        expect(url).toBe('/pictures');
        expect(init.method).toBe('POST');
        expect((init.body as FormData).get('picture')).toBeInstanceOf(File);
    });

    it.each([401, 403, 413, 422])('returns the refusal answered with status %i', async (status) => {
        answer(Response.json({ ok: false, error: 'PICTURE_TOO_LARGE' }, { status }));

        expect(await uploadPicture(FILE)).toEqual({ ok: false, error: 'PICTURE_TOO_LARGE' });
    });

    it.each([
        ['a broken request', new Response(null, { status: 400 })],
        ['a missing length', new Response(null, { status: 411 })],
        ['a JSON server error', Response.json({ message: 'boom' }, { status: 500 })],
        [
            "a proxy's page refusing a large body",
            new Response('<html>413</html>', { status: 413, headers: { 'content-type': 'text/html' } })
        ]
    ])('throws on %s', async (_, response) => {
        answer(response);

        await expect(uploadPicture(FILE)).rejects.toThrow();
    });
});
