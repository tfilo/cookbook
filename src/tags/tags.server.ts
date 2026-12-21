// The services behind Značky: the named list of Tags.
import { db } from '../db.server';
import { namedListService } from '../named-lists/named-list.server';
import { canManageTags } from '../permissions/permissions';

/** An Admin lists, adds, renames and deletes Tags. */
export const tagsService = namedListService(db.tag, canManageTags);
