import { createFileRoute, notFound } from '@tanstack/react-router';
import { readSessionUser } from '../auth/session-cookie.server';
import { receiveBackupImport } from '../backup/backup-upload.server';
import { backupMaxBytes } from '../backup/backup-import';
import { getEnv } from '../config/env.server';
import { wallClockNow } from '../wall-clock';

// Imports a Backup, the body of the request, for Admins only (POST /backup-import).
// There is no page here: opening the address shows the app's not-found page.
export const Route = createFileRoute('/backup-import')({
    beforeLoad: () => {
        throw notFound();
    },
    server: {
        handlers: {
            POST: ({ request }) =>
                receiveBackupImport(request, {
                    readUser: readSessionUser,
                    now: wallClockNow,
                    maxBytes: backupMaxBytes(getEnv().backupMaxMb)
                })
        }
    }
});
