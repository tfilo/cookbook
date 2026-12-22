import { DomainError } from '../domain-error';
import { errorKeyFor } from '../error-key';

/** Why an operation on a Unit was refused. Each code has a Slovak message under `units.errors` in the translations. */
export const UnitErrorCode = {
    /** The request has no session of an Active User. */
    UNAUTHENTICATED: 'UNAUTHENTICATED',
    /** The acting User may not manage Units. */
    FORBIDDEN: 'FORBIDDEN',
    /** The Unit was deleted meanwhile, for example by another Admin. */
    NOT_FOUND: 'NOT_FOUND',
    /** Another Unit, in any Unit group, has this name, whatever its letter case. */
    NAME_TAKEN: 'NAME_TAKEN',
    /** The chosen Unit group was deleted meanwhile. */
    UNIT_GROUP_NOT_FOUND: 'UNIT_GROUP_NOT_FOUND',
    /** An Ingredient uses the Unit, so it cannot be deleted. */
    IN_USE: 'IN_USE'
} as const;

export type UnitErrorCode = (typeof UnitErrorCode)[keyof typeof UnitErrorCode];

/** A typed domain error thrown by the Units services. */
export class UnitError extends DomainError<UnitErrorCode> {}

export function isUnitError(error: unknown): error is UnitError {
    return error instanceof UnitError;
}

/** The translation key of a refused or failed action on a Unit. */
export const unitErrorKey = errorKeyFor<UnitErrorCode>('units');
