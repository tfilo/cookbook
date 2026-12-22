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

const NO_STORE = { 'Cache-Control': 'no-store' };

/** The status of a refused upload; any other refusal is 422. */
const REFUSAL_STATUS: Partial<Record<RecipeErrorCode, number>> = {
    [RecipeErrorCode.UNAUTHENTICATED]: 401,
    [RecipeErrorCode.FORBIDDEN]: 403,
    [RecipeErrorCode.PICTURE_TOO_LARGE]: 413
};

/** A refusal the Recipe form translates: its code, with the status REFUSAL_STATUS gives it. */
function refuse(error: RecipeErrorCode): Response {
    const status = REFUSAL_STATUS[error] ?? 422;
    return Response.json({ ok: false, error }, { status, headers: NO_STORE });
}

/** A broken request, which the Recipe form never sends: no body, and the form reports it as UNEXPECTED. */
function broken(status: 400 | 411): Response {
    return new Response(null, { status, headers: NO_STORE });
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

/**
 * Stores the one picture of a multipart POST as a pending upload of the logged-in User, and answers its id. Before the
 * body is read, it refuses a visitor who is not logged in (401), a User whose Role may not add Pictures (403), and a
 * missing (411), malformed (400) or too large (413) Content-Length. The body is read only up to its declared length:
 * a longer one is refused as too large too.
 */
export async function receivePictureUpload(request: Request, deps: PictureUploadDeps): Promise<Response> {
    const user = await deps.readUser();
    if (!user) {
        return refuse(RecipeErrorCode.UNAUTHENTICATED);
    }
    if (!canAddRecipe(user)) {
        return refuse(RecipeErrorCode.FORBIDDEN);
    }
    const declared = request.headers.get('content-length');
    if (declared === null) {
        return broken(411);
    }
    if (!/^\d+$/.test(declared)) {
        return broken(400);
    }
    const length = Number(declared);
    if (length > MAX_UPLOAD_BYTES) {
        return refuse(RecipeErrorCode.PICTURE_TOO_LARGE);
    }
    const body = await readAtMost(request, length);
    if (!body) {
        return refuse(RecipeErrorCode.PICTURE_TOO_LARGE);
    }
    const picture = await pictureOf(body, request.headers.get('content-type'));
    if (!picture) {
        return broken(400);
    }
    const result = await toResult(isRecipeError, () => picturesService.upload(user, picture, deps.now()));
    return result.ok ? Response.json(result, { headers: NO_STORE }) : refuse(result.error);
}
