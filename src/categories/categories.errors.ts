import { DomainError } from '../domain-error';

/** Why an operation on Categories was refused. Each code has a Slovak message under `categories.errors` in the translations. */
export const CategoriesErrorCode = {
    /** The acting User is not an Admin. */
    FORBIDDEN: 'FORBIDDEN',
    /** The Category was deleted meanwhile, for example by another Admin. */
    CATEGORY_NOT_FOUND: 'CATEGORY_NOT_FOUND',
    /** Another Category has this name, whatever its letter case. */
    NAME_TAKEN: 'NAME_TAKEN'
} as const;

export type CategoriesErrorCode = (typeof CategoriesErrorCode)[keyof typeof CategoriesErrorCode];

/** A typed domain error thrown by the services that manage Categories. */
export class CategoriesError extends DomainError<CategoriesErrorCode> {}

export function isCategoriesError(error: unknown): error is CategoriesError {
    return error instanceof CategoriesError;
}
