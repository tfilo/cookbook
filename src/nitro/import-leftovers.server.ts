import { definePlugin } from 'nitro';
import { deleteImportLeftovers } from '../backup/backup-upload.server';

// Deletes the temporary files of an Import that the previous server did not live to finish. Nitro runs plugins before it
// serves any request, and this one does not return until it is done, so it never touches a running Import.
export default definePlugin(() => {
    try {
        deleteImportLeftovers();
    } catch (error) {
        console.error('Could not delete the temporary files of an unfinished Import', error);
    }
});
