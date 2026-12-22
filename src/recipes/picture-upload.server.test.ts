import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import type { SessionUser } from '../auth/auth.types';
import { Role } from '../generated/prisma/client';
import { MAX_UPLOAD_BYTES, receivePictureUpload } from './picture-upload.server';
import { MAX_PICTURE_BYTES } from './pictures.schema';
import { picturesService } from './pictures.server';

const NOW = '2026-12-22T10:00:00';

/** A Creator, who may upload pictures. */
function creator() {
    return createTestUser('peter', NOW, { role: Role.CREATOR });
}

/** A POST /pictures request with `body`, declaring `contentLength` (the body's length unless given; null for none). */
function uploadRequest(body: Uint8Array, contentLength: string | null = String(body.byteLength), contentType?: string): Request {
    const headers = new Headers();
    if (contentLength !== null) {
        headers.set('content-length', contentLength);
    }
    if (contentType !== undefined) {
        headers.set('content-type', contentType);
    }
    return new Request('http://localhost/pictures', {
        method: 'POST',
        body: new Blob([new Uint8Array(body)]).stream(),
        duplex: 'half',
        headers
    } as RequestInit);
}

/** A PNG picture of one colour, as the browser uploads it. */
async function png(width = 40, height = 30): Promise<File> {
    const bytes = await sharp({ create: { width, height, channels: 3, background: { r: 30, g: 120, b: 200 } } })
        .png()
        .toBuffer();
    return new File([new Uint8Array(bytes)], 'polievka.png', { type: 'image/png' });
}

/** `form` encoded as multipart/form-data, as the browser sends it: its bytes and Content-Type. */
async function multipart(form: FormData): Promise<{ body: Uint8Array; contentType: string }> {
    const encoded = new Request('http://localhost/', { method: 'POST', body: form });
    return { body: new Uint8Array(await encoded.arrayBuffer()), contentType: encoded.headers.get('content-type') ?? '' };
}

/** A form with `files` as its `picture` fields. */
function formOf(...files: (File | string)[]): FormData {
    const form = new FormData();
    for (const file of files) {
        form.append('picture', file);
    }
    return form;
}

/** A POST /pictures request of the form with `files` as its `picture` fields. */
async function pictureRequest(...files: (File | string)[]): Promise<Request> {
    const { body, contentType } = await multipart(formOf(...files));
    return uploadRequest(body, String(body.byteLength), contentType);
}

/** The deps of an upload by `user`, or by a visitor who is not logged in. */
function uploadBy(user: SessionUser | null) {
    return { readUser: () => Promise.resolve(user), now: () => NOW };
}

describe('receivePictureUpload', () => {
    it('refuses a visitor who is not logged in without reading the body', async () => {
        const request = uploadRequest(new Uint8Array(100));

        const response = await receivePictureUpload(request, uploadBy(null));

        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
        expect(request.bodyUsed).toBe(false);
    });

    it('refuses a Viewer without reading the body', async () => {
        const viewer = await createTestUser('eva', NOW, { role: Role.VIEWER });
        const request = uploadRequest(new Uint8Array(100));

        const response = await receivePictureUpload(request, uploadBy(viewer));

        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ ok: false, error: 'FORBIDDEN' });
        expect(request.bodyUsed).toBe(false);
    });

    it('refuses a request without a Content-Length without reading the body', async () => {
        const request = uploadRequest(new Uint8Array(100), null);

        const response = await receivePictureUpload(request, uploadBy(await creator()));

        expect(response.status).toBe(411);
        expect(request.bodyUsed).toBe(false);
    });

    it('reads a body of exactly the limit, refusing it only as no form', async () => {
        const request = uploadRequest(new Uint8Array(MAX_UPLOAD_BYTES), String(MAX_UPLOAD_BYTES), 'image/png');

        const response = await receivePictureUpload(request, uploadBy(await creator()));

        expect(response.status).toBe(400);
        expect(request.bodyUsed).toBe(true);
    });

    it('refuses a Content-Length too large to be a number as too large', async () => {
        const request = uploadRequest(new Uint8Array(100), '99999999999999999999999');

        const response = await receivePictureUpload(request, uploadBy(await creator()));

        expect(response.status).toBe(413);
        expect(request.bodyUsed).toBe(false);
    });

    it('refuses a body shorter than its Content-Length as a broken request', async () => {
        const { body, contentType } = await multipart(formOf(await png()));
        const request = uploadRequest(body.subarray(0, body.byteLength - 10), String(body.byteLength), contentType);

        const response = await receivePictureUpload(request, uploadBy(await creator()));

        expect(response.status).toBe(400);
    });

    it.each(['', 'abc', '-1', '1.5', '1e3', '0x10', '10, 10'])(
        'refuses a malformed Content-Length %j without reading the body',
        async (contentLength) => {
            const request = uploadRequest(new Uint8Array(100), contentLength);

            const response = await receivePictureUpload(request, uploadBy(await creator()));

            expect(response.status).toBe(400);
            expect(request.bodyUsed).toBe(false);
        }
    );

    it('refuses a Content-Length above the limit as too large without reading the body', async () => {
        const request = uploadRequest(new Uint8Array(100), String(MAX_UPLOAD_BYTES + 1));

        const response = await receivePictureUpload(request, uploadBy(await creator()));

        expect(response.status).toBe(413);
        expect(await response.json()).toEqual({ ok: false, error: 'PICTURE_TOO_LARGE' });
        expect(request.bodyUsed).toBe(false);
    });

    it("stores a Creator's picture as their pending upload and answers its id", async () => {
        const peter = await creator();

        const response = await receivePictureUpload(await pictureRequest(await png()), uploadBy(peter));

        expect(response.status).toBe(200);
        const result = (await response.json()) as { ok: true; value: { id: string } };
        expect(result).toEqual({ ok: true, value: { id: expect.any(String) } });
        const stored = await sharp(await picturesService.read(peter, result.value.id, 'small')).metadata();
        expect(stored).toMatchObject({ format: 'webp', width: 40, height: 30 });
    });

    it('refuses as too large a body above the limit that declares a smaller Content-Length', async () => {
        const request = uploadRequest(new Uint8Array(MAX_UPLOAD_BYTES + 1), '100');

        const response = await receivePictureUpload(request, uploadBy(await creator()));

        expect(response.status).toBe(413);
        expect(await response.json()).toEqual({ ok: false, error: 'PICTURE_TOO_LARGE' });
    });

    it('refuses as too large a body longer than its Content-Length, even within the limit', async () => {
        const { body, contentType } = await multipart(formOf(await png()));
        const request = uploadRequest(body, String(body.byteLength - 1), contentType);

        const response = await receivePictureUpload(request, uploadBy(await creator()));

        expect(response.status).toBe(413);
        expect(await response.json()).toEqual({ ok: false, error: 'PICTURE_TOO_LARGE' });
    });

    it.each([
        ['no picture', () => pictureRequest()],
        ['two pictures', async () => pictureRequest(await png(), await png())],
        ['text instead of a file', () => pictureRequest('polievka')],
        ['a body that is no form', () => Promise.resolve(uploadRequest(new Uint8Array(100), '100', 'image/png'))],
        ['a broken multipart body', () => Promise.resolve(uploadRequest(new Uint8Array(100), '100', 'multipart/form-data; boundary=x'))]
    ])('refuses %s as a broken request', async (_, request) => {
        const response = await receivePictureUpload(await request(), uploadBy(await creator()));

        expect(response.status).toBe(400);
    });

    it('accepts a Content-Length with leading zeros', async () => {
        const { body, contentType } = await multipart(formOf(await png()));
        const request = uploadRequest(body, `00${body.byteLength}`, contentType);

        const response = await receivePictureUpload(request, uploadBy(await creator()));

        expect(response.status).toBe(200);
    });

    it('refuses a picture larger than 10 MB that fits in the request limit', async () => {
        const big = new File([new Uint8Array(MAX_PICTURE_BYTES + 1)], 'polievka.png', { type: 'image/png' });

        const response = await receivePictureUpload(await pictureRequest(big), uploadBy(await creator()));

        expect(response.status).toBe(413);
        expect(await response.json()).toEqual({ ok: false, error: 'PICTURE_TOO_LARGE' });
    });

    it('refuses a file that is no picture', async () => {
        const text = new File(['polievka'], 'polievka.png', { type: 'image/png' });

        const response = await receivePictureUpload(await pictureRequest(text), uploadBy(await creator()));

        expect(response.status).toBe(422);
        expect(await response.json()).toEqual({ ok: false, error: 'PICTURE_UNSUPPORTED' });
    });
});
