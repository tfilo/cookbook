import { DomainError } from '../domain-error';

/** Why an operation on Tags was refused. Each code has a Slovak message under `tags.errors` in the translations. */
export const TagsErrorCode = {
    /** The acting User is not an Admin. */
    FORBIDDEN: 'FORBIDDEN',
    /** The Tag was deleted meanwhile, for example by another Admin. */
    TAG_NOT_FOUND: 'TAG_NOT_FOUND',
    /** Another Tag has this name, whatever its letter case. */
    NAME_TAKEN: 'NAME_TAKEN'
} as const;

export type TagsErrorCode = (typeof TagsErrorCode)[keyof typeof TagsErrorCode];

/** A typed domain error thrown by the services that manage Tags. */
export class TagsError extends DomainError<TagsErrorCode> {}

export function isTagsError(error: unknown): error is TagsError {
    return error instanceof TagsError;
}
