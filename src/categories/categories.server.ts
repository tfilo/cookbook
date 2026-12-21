// The services behind Kategórie: the named list of Categories.
import { db } from '../db.server';
import { namedListService } from '../named-lists/named-list.server';
import { canManageCategories } from '../permissions/permissions';

/** An Admin lists, adds, renames and deletes Categories. */
export const categoriesService = namedListService(db.category, canManageCategories);
