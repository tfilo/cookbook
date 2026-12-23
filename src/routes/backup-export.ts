import { createFileRoute } from '@tanstack/react-router';
import { readSessionUser } from '../auth/session-cookie.server';
import { serveBackup } from '../backup/backup-download.server';
import { wallClockNow } from '../wall-clock';

// The whole cookbook as a Backup, for Admins only (GET /backup-export).
export const Route = createFileRoute('/backup-export')({
    server: {
        handlers: {
            GET: () => serveBackup(wallClockNow(), { readUser: readSessionUser })
        }
    }
});
