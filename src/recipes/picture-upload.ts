// The browser's side of POST /pictures (src/routes/pictures/index.ts).
import type { ActionResult } from '../action-result';
import type { RecipeErrorCode } from './recipes.errors';

/**
 * Uploads one picture as a pending upload and returns its id, or the code of the refusal the server answered. Anything
 * else, such as a broken request or a server error, throws, for runAction to report it as UNEXPECTED.
 */
export async function uploadPicture(file: File): Promise<ActionResult<{ id: string }, RecipeErrorCode>> {
    const body = new FormData();
    body.append('picture', file);
    const response = await fetch('/pictures', { method: 'POST', body });
    if (!response.headers.get('content-type')?.startsWith('application/json')) {
        throw new Error(`The picture upload failed with status ${response.status}`);
    }
    return (await response.json()) as ActionResult<{ id: string }, RecipeErrorCode>;
}
