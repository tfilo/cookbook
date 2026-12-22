import { DomainError } from '../domain-error';
import { errorKeyFor } from '../error-key';
import type { NamedListKey } from './named-list-key';

/**
 * Why an operation on a named list was refused. Each list has a Slovak message for each code under
 * `<list>.errors` in the translations, such as `tags.errors.NAME_TAKEN`.
 */
export const NamedListErrorCode = {
    /** The request has no session of an Active User. */
    UNAUTHENTICATED: 'UNAUTHENTICATED',
    /** The acting User may not manage this list. */
    FORBIDDEN: 'FORBIDDEN',
    /** The item was deleted meanwhile, for example by another Admin. */
    NOT_FOUND: 'NOT_FOUND',
    /** Another item of the list has this name, whatever its letter case. */
    NAME_TAKEN: 'NAME_TAKEN',
    /** The item cannot be deleted while something refers to it, such as a Unit group that holds a Unit. */
    IN_USE: 'IN_USE'
} as const;

export type NamedListErrorCode = (typeof NamedListErrorCode)[keyof typeof NamedListErrorCode];

/** A typed domain error thrown by the services that manage a named list. */
export class NamedListError extends DomainError<NamedListErrorCode> {}

export function isNamedListError(error: unknown): error is NamedListError {
    return error instanceof NamedListError;
}

/** The translation key of a refused or failed action on the named list `list`, such as `tags`. */
export const namedListErrorKey = (list: NamedListKey) => errorKeyFor<NamedListErrorCode>(list);
