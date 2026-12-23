import { DomainError } from '../domain-error';
import { errorKeyFor } from '../error-key';
import type { BackupProblem } from './backup.types';

/** Why an Import was refused. Each code has a Slovak message under `backup.errors` in the translations. */
export const BackupErrorCode = {
    /** The request has no session of an Active User. */
    UNAUTHENTICATED: 'UNAUTHENTICATED',
    /** The acting User is not an Admin. */
    FORBIDDEN: 'FORBIDDEN',
    /** The file is larger than BACKUP_MAX_MB. */
    TOO_LARGE: 'TOO_LARGE',
    /** Another Import has not finished yet. */
    ALREADY_RUNNING: 'ALREADY_RUNNING',
    /** The file is not a valid Backup; the refusal lists its problems. */
    INVALID_FILE: 'INVALID_FILE'
} as const;

export type BackupErrorCode = (typeof BackupErrorCode)[keyof typeof BackupErrorCode];

/** A typed domain error thrown by the Import. INVALID_FILE says everything that is wrong with the file. */
export class BackupError extends DomainError<BackupErrorCode> {
    readonly problems?: BackupProblem[];

    constructor(code: BackupErrorCode, problems?: BackupProblem[]) {
        super(code);
        this.problems = problems;
    }
}

export function isBackupError(error: unknown): error is BackupError {
    return error instanceof BackupError;
}

/** The translation key of a refused or failed Import. */
export const backupErrorKey = errorKeyFor<BackupErrorCode>('backup');
