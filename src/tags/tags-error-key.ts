import { errorKeyFor } from '../error-key';
import type { TagsErrorCode } from './tags.errors';

/** The translation key of a refused or failed action on Tags. */
export const tagsErrorKey = errorKeyFor<TagsErrorCode>('tags');
