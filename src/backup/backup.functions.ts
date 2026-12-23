// Server functions for the Import section of the Profile page.
import { createServerFn } from '@tanstack/react-start';
import { runForActor, type ActionResult } from '../action-result';
import { getEnv } from '../config/env.server';
import { canManageBackups } from '../permissions/permissions';
import { BackupError, BackupErrorCode, isBackupError } from './backup.errors';

/** The largest Backup the Import reads, in MB. Only for an Admin. */
export const getBackupMaxMbFn = createServerFn({ method: 'GET' }).handler((): Promise<ActionResult<number, BackupErrorCode>> =>
    runForActor(
        isBackupError,
        () => new BackupError(BackupErrorCode.UNAUTHENTICATED),
        (actor) =>
            canManageBackups(actor) ? Promise.resolve(getEnv().backupMaxMb) : Promise.reject(new BackupError(BackupErrorCode.FORBIDDEN))
    )
);
