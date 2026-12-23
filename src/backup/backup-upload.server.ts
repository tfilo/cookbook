// POST /backup-import: one Backup, checked before its body is read, stored in a temporary file and imported.
import { rmSync } from 'node:fs';
import { mkdir, mkdtemp, open, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { SessionUser } from '../auth/auth.types';
import { getEnv } from '../config/env.server';
import { canManageBackups } from '../permissions/permissions';
import { importBackup } from './backup-import.server';
import { BackupError, BackupErrorCode, isBackupError } from './backup.errors';
import type { ImportSummary } from './backup.types';

export type BackupUploadDeps = {
    /** The User of the request's session, or null. */
    readUser: () => Promise<SessionUser | null>;
    /** The wall-clock time of the Import. */
    now: () => string;
    /** The largest Backup accepted, in bytes: the ZIP, and what is unpacked from it. */
    maxBytes: number;
};

const NO_STORE = { 'Cache-Control': 'no-store' };

const REFUSAL_STATUS: Record<BackupErrorCode, number> = {
    [BackupErrorCode.UNAUTHENTICATED]: 401,
    [BackupErrorCode.FORBIDDEN]: 403,
    [BackupErrorCode.TOO_LARGE]: 413,
    [BackupErrorCode.ALREADY_RUNNING]: 409,
    [BackupErrorCode.INVALID_FILE]: 422
};

/** A refusal the Profile page translates: its code, and for an invalid file its problems. */
function refuse({ code, problems }: BackupError): Response {
    return Response.json({ ok: false, error: code, details: problems }, { status: REFUSAL_STATUS[code], headers: NO_STORE });
}

/** A broken request, which the Profile page never sends: no body, and the page reports it as UNEXPECTED. */
function broken(status: 400 | 411 | 415): Response {
    return new Response(null, { status, headers: NO_STORE });
}

/**
 * Where a running Import keeps the uploaded ZIP and its unfinished pictures: beside the stored pictures, because in
 * production only that volume is writable, and because files then move among the stored ones without being copied.
 */
function importsDir(): string {
    return join(getEnv().uploadDir, 'imports');
}

/** Deletes what an Import left behind when the server stopped in the middle of it. Only for the start of the server. */
export function deleteImportLeftovers(): void {
    rmSync(importsDir(), { recursive: true, force: true });
}

/**
 * Writes the request's body to a new file at `path` as it arrives. False when it is not exactly `length` bytes long or
 * breaks off; a body longer than that is refused as too large, and its rest is never read.
 */
async function saveBody(request: Request, path: string, length: number): Promise<boolean> {
    const file = await open(path, 'wx');
    try {
        const reader = request.body?.getReader();
        let size = 0;
        while (reader) {
            // A read fails only when the browser or the proxy gives the upload up.
            const chunk = await reader.read().catch(() => null);
            if (!chunk) {
                return false;
            }
            if (chunk.done) {
                break;
            }
            size += chunk.value.byteLength;
            if (size > length) {
                await reader.cancel();
                throw new BackupError(BackupErrorCode.TOO_LARGE);
            }
            await file.appendFile(chunk.value);
        }
        return size === length;
    } finally {
        await file.close();
    }
}

/** Whether an Import is running. The app runs as a single instance, so its own memory is enough to know. */
let importing = false;

/**
 * Imports the Backup that is the body of the request, and answers what was added (ImportSummary). Before the body is
 * read, it refuses a visitor who is not logged in (401), a User who is not an Admin (403), any type but application/zip
 * (415), a missing (411), malformed (400) or too large (413) Content-Length, and an Import while another one runs (409).
 * An invalid file is refused with a list of its problems (422). The Import goes on when the browser stops waiting.
 */
export async function receiveBackupImport(request: Request, { readUser, now, maxBytes }: BackupUploadDeps): Promise<Response> {
    const user = await readUser();
    if (!user) {
        return refuse(new BackupError(BackupErrorCode.UNAUTHENTICATED));
    }
    if (!canManageBackups(user)) {
        return refuse(new BackupError(BackupErrorCode.FORBIDDEN));
    }
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/zip') {
        return broken(415);
    }
    const declared = request.headers.get('content-length');
    if (declared === null) {
        return broken(411);
    }
    if (!/^\d+$/.test(declared)) {
        return broken(400);
    }
    const length = Number(declared);
    if (length > maxBytes) {
        return refuse(new BackupError(BackupErrorCode.TOO_LARGE));
    }
    if (importing) {
        return refuse(new BackupError(BackupErrorCode.ALREADY_RUNNING));
    }

    importing = true;
    let dir: string | undefined;
    try {
        await mkdir(importsDir(), { recursive: true });
        dir = await mkdtemp(join(importsDir(), 'import-'));
        const path = join(dir, 'backup.zip');
        if (!(await saveBody(request, path, length))) {
            return broken(400);
        }
        const summary: ImportSummary = await importBackup(user, path, { maxBytes, workDir: dir, now: now() });
        return Response.json({ ok: true, value: summary }, { headers: NO_STORE });
    } catch (error) {
        if (isBackupError(error)) {
            return refuse(error);
        }
        throw error;
    } finally {
        if (dir !== undefined) {
            // A folder that cannot be deleted does not undo the Import; the next start of the server deletes it.
            await rm(dir, { recursive: true, force: true }).catch((error: unknown) => {
                console.error(`Could not delete the Import's temporary folder ${dir}`, error);
            });
        }
        importing = false;
    }
}
