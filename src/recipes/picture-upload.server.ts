// POST /pictures: one picture upload, checked before its body is read.
import type { SessionUser } from '../auth/auth.types';
import { canAddRecipe } from '../permissions/permissions';
import { toResult } from '../action-result';
import { MAX_PICTURE_BYTES, parsePictureUpload } from './pictures.schema';
import { picturesService } from './pictures.server';
import { isRecipeError, RecipeErrorCode } from './recipes.errors';

/**
 * The largest request body accepted: a picture of MAX_PICTURE_BYTES and room for the multipart form around it. The
 * reverse proxy may refuse larger bodies before they reach the app (README).
 */
export const MAX_UPLOAD_BYTES = MAX_PICTURE_BYTES + 64 * 1024;

export type PictureUploadDeps = {
    /** The User of the request's session, or null. */
    readUser: () => Promise<SessionUser | null>;
    /** The wall-clock time of the upload. */
    now: () => string;
};

function json(status: number, body: unknown): Response {
    return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function tooLarge(): Response {
    return json(413, { ok: false, error: RecipeErrorCode.PICTURE_TOO_LARGE });
}

/** The request's body, or null as soon as it runs past `limit` bytes: the rest is never read. */
async function readAtMost(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
    if (!request.body) {
        return new Uint8Array();
    }
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) {
            return Buffer.concat(chunks, size);
        }
        size += value.byteLength;
        if (size > limit) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
}

/** The picture file of a multipart form, or null when the body is no form with exactly one picture: a broken request. */
async function pictureOf(body: Uint8Array<ArrayBuffer>, contentType: string | null): Promise<File | null> {
    try {
        const form = await new Response(body, { headers: { 'content-type': contentType ?? '' } }).formData();
        return parsePictureUpload(form).picture;
    } catch (error) {
        if (error instanceof TypeError) {
            return null;
        }
        throw error;
    }
}

/** The status of a refused upload; any other refusal is 422. */
const REFUSAL_STATUS: Partial<Record<RecipeErrorCode, number>> = {
    [RecipeErrorCode.FORBIDDEN]: 403,
    [RecipeErrorCode.PICTURE_TOO_LARGE]: 413
};

export async function receivePictureUpload(request: Request, deps: PictureUploadDeps): Promise<Response> {
    const user = await deps.readUser();
    if (!user) {
        return json(401, { ok: false, error: RecipeErrorCode.FORBIDDEN });
    }
    if (!canAddRecipe(user)) {
        return json(403, { ok: false, error: RecipeErrorCode.FORBIDDEN });
    }
    const declared = request.headers.get('content-length');
    if (declared === null) {
        return new Response(null, { status: 411 });
    }
    if (!/^\d+$/.test(declared)) {
        return new Response(null, { status: 400 });
    }
    const length = Number(declared);
    if (length > MAX_UPLOAD_BYTES) {
        return tooLarge();
    }
    const body = await readAtMost(request, length);
    if (!body) {
        return tooLarge();
    }
    const picture = await pictureOf(body, request.headers.get('content-type'));
    if (!picture) {
        return new Response(null, { status: 400 });
    }
    const result = await toResult(isRecipeError, () => picturesService.upload(user, picture, deps.now()));
    if (result.ok) {
        return json(200, result);
    }
    return json(REFUSAL_STATUS[result.error] ?? 422, result);
}
