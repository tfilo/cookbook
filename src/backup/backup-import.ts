// The browser's side of POST /backup-import (src/routes/backup-import.ts).
import { z } from 'zod';
import type { ActionResult } from '../action-result';
import { translated } from '../validation';
import type { BackupErrorCode } from './backup.errors';
import type { BackupProblem, ImportSummary } from './backup.types';

/** How an Import ended. A refused file comes with its problems. */
export type ImportResult = ActionResult<ImportSummary, BackupErrorCode, BackupProblem[]>;

/** BACKUP_MAX_MB in bytes. */
export function backupMaxBytes(maxMb: number): number {
    return maxMb * 1024 * 1024;
}

/** The Import form: one file of at most `maxMb` MB, so a larger one is refused before it is sent. */
export function backupFileSchema(maxMb: number) {
    return z.object({
        file: z
            .file({ error: translated('validation.required') })
            .max(backupMaxBytes(maxMb), { error: translated('backup.import.tooLarge', { max: maxMb }) })
            .nullable()
            .refine((file) => file !== null, { error: translated('validation.required') })
    });
}

/** The statuses of a finished Import and of the refusals POST /backup-import answers with an error code. */
const ANSWERED = [200, 401, 403, 409, 413, 422];

/**
 * Sends a Backup to be imported and returns what was added, or the refusal the server answered. Anything else, such as a
 * broken request, a server error or a lost connection, throws, for runAction to report it as UNEXPECTED: the Import may
 * then have finished all the same.
 */
export async function sendBackup(file: File): Promise<ImportResult> {
    const response = await fetch('/backup-import', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: file });
    // Only the route's own answers are JSON with these statuses: a broken request, a server error or a proxy's page is not.
    if (!ANSWERED.includes(response.status) || !response.headers.get('content-type')?.startsWith('application/json')) {
        throw new Error(`The Import failed with status ${response.status}`);
    }
    return (await response.json()) as ImportResult;
}
