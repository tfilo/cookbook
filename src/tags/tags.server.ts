// The services behind Značky: the named list of Tags.
import type { SessionUser } from '../auth/auth.types';
import { db } from '../db.server';
import { manageGuards } from '../manage-guards';
import { NamedListError, NamedListErrorCode } from '../named-lists/named-list.errors';
import { namedListService } from '../named-lists/named-list.server';
import { canManageTags } from '../permissions/permissions';

const { assertCanManage } = manageGuards(canManageTags, (code) => new NamedListError(NamedListErrorCode[code]));

/**
 * An Admin lists, adds, renames and deletes Tags. Deleting a Tag removes it from every Recipe that has it, so before
 * asking to confirm, the page says how many Recipes that is.
 */
export const tagsService = {
    ...namedListService(db.tag, canManageTags),

    /** How many Recipes have the Tag: none when it was deleted meanwhile. */
    async countRecipes(actor: SessionUser, id: string): Promise<number> {
        assertCanManage(actor);
        return db.recipe.count({ where: { tags: { some: { id } } } });
    }
};
