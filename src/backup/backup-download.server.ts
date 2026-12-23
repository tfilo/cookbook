// GET /backup-export: the whole cookbook as a Backup, for Admins only.
import { Readable } from 'node:stream';
import type { SessionUser } from '../auth/auth.types';
import { canManageBackups } from '../permissions/permissions';
import { exportCookbook } from './backup-export.server';

export type BackupDownloadDeps = {
    /** The User of the request's session, or null. */
    readUser: () => Promise<SessionUser | null>;
};

/** A refusal with no body. */
function refuse(status: 401 | 403): Response {
    return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * The Backup as a file to save, named after the day of the wall-clock `now`. Anyone not logged in gets 401, a User who
 * is not an Admin 403. The ZIP is made while it is sent, so a failure halfway breaks the download off.
 */
export async function serveBackup(now: string, { readUser }: BackupDownloadDeps): Promise<Response> {
    const user = await readUser();
    if (!user) {
        return refuse(401);
    }
    if (!canManageBackups(user)) {
        return refuse(403);
    }
    const zip = await exportCookbook();
    return new Response(Readable.toWeb(zip) as ReadableStream<Uint8Array<ArrayBuffer>>, {
        headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="cookbook-backup-${now.slice(0, 10)}.zip"`,
            'Cache-Control': 'no-store'
        }
    });
}
