// GET /pictures/$pictureId/$size: a Recipe's Picture in one of its sizes, for logged-in Users only.
import type { SessionUser } from '../auth/auth.types';
import { pictureParamsSchema } from './pictures.schema';
import { picturesService } from './pictures.server';
import { isRecipeError } from './recipes.errors';

export type PictureDownloadDeps = {
    /** The User of the request's session, or null. */
    readUser: () => Promise<SessionUser | null>;
};

/** A refusal with no body, so it says nothing about the Picture. */
function refuse(status: 401 | 404): Response {
    return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * The Picture the route's `params` name, as WebP. An address that names no Picture is 404 whoever asks; anyone not
 * logged in gets 401; a Picture that does not exist, or a pending upload of someone else, is 404. A Picture's id is
 * never reused, so the browser may keep the file for good.
 */
export async function servePicture(params: Record<string, string>, { readUser }: PictureDownloadDeps): Promise<Response> {
    const parsed = pictureParamsSchema.safeParse(params);
    if (!parsed.success) {
        return refuse(404);
    }
    const user = await readUser();
    if (!user) {
        return refuse(401);
    }
    try {
        const picture = await picturesService.read(user, parsed.data.pictureId, parsed.data.size);
        return new Response(new Uint8Array(picture), {
            headers: {
                'Content-Type': 'image/webp',
                'Cache-Control': 'private, max-age=31536000, immutable',
                'X-Content-Type-Options': 'nosniff'
            }
        });
    } catch (error) {
        if (isRecipeError(error)) {
            return refuse(404);
        }
        throw error;
    }
}
