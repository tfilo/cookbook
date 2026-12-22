// The browser's side of POST /pictures (src/routes/pictures/index.ts).
import type { ActionResult } from '../action-result';
import type { RecipeErrorCode } from './recipes.errors';

/** The statuses of a stored picture and of the refusals POST /pictures answers with an error code. */
const ANSWERED = [200, 401, 403, 413, 422];

/**
 * Uploads one picture as a pending upload and returns its id, or the code of the refusal the server answered. Anything
 * else, such as a broken request or a server error, throws, for runAction to report it as UNEXPECTED.
 */
export async function uploadPicture(file: File): Promise<ActionResult<{ id: string }, RecipeErrorCode>> {
    const body = new FormData();
    body.append('picture', file);
    const response = await fetch('/pictures', { method: 'POST', body });
    // Only the route's own answers are JSON with these statuses: a broken request, a server error or a proxy's page is not.
    if (!ANSWERED.includes(response.status) || !response.headers.get('content-type')?.startsWith('application/json')) {
        throw new Error(`The picture upload failed with status ${response.status}`);
    }
    return (await response.json()) as ActionResult<{ id: string }, RecipeErrorCode>;
}
