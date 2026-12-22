import { createFileRoute } from '@tanstack/react-router';
import { readSessionUser } from '../../../auth/session-cookie.server';
import { pictureParamsSchema } from '../../../recipes/pictures.schema';
import { picturesService } from '../../../recipes/pictures.server';
import { isRecipeError } from '../../../recipes/recipes.errors';

/** A refusal with no body, so it says nothing about the Picture. */
function refuse(status: 401 | 404): Response {
    return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
}

// A Recipe's Picture in one of its sizes, for logged-in Users only: anyone else gets 401. A Picture that does not exist,
// or a pending upload of someone else, is 404. A Picture's id is never reused, so the browser may keep the file for good.
export const Route = createFileRoute('/pictures/$pictureId/$size')({
    server: {
        handlers: {
            GET: async ({ params }) => {
                const parsed = pictureParamsSchema.safeParse(params);
                if (!parsed.success) {
                    return refuse(404);
                }
                const user = await readSessionUser();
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
        }
    }
});
