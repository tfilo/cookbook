// The services behind Značky: an Admin lists, adds, renames and deletes Tags.
import type { SessionUser } from '../auth/auth.types';
import { db } from '../db.server';
import { Prisma } from '../generated/prisma/client';
import { canManageTags } from '../permissions/permissions';
import { TagsError, TagsErrorCode } from './tags.errors';
import type { CreateTagInput, RenameTagInput } from './tags.schema';

/** One row of Značky. */
export type TagListItem = { id: string; name: string };

const tagListItemSelect = { id: true, name: true } as const;

/** Refuses the operation unless the acting User may manage Tags. The caller resolved them from an Active session. */
function assertCanManageTags(actor: SessionUser) {
    if (!canManageTags(actor)) {
        throw new TagsError(TagsErrorCode.FORBIDDEN);
    }
}

/** Every Tag, for an Admin, sorted by name the Slovak way: the column's collation does it. */
export async function listTags(actor: SessionUser): Promise<TagListItem[]> {
    assertCanManageTags(actor);
    return db.tag.findMany({ select: tagListItemSelect, orderBy: { name: 'asc' } });
}

/** Turns the unique index's refusal of a name another Tag has, whatever its letter case, into NAME_TAKEN. */
async function refuseTakenName<T>(write: () => Promise<T>): Promise<T> {
    try {
        return await write();
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new TagsError(TagsErrorCode.NAME_TAKEN);
        }
        throw error;
    }
}

/** Adds a Tag. Its name must differ from every other Tag's, whatever the letter case. */
export async function createTag(actor: SessionUser, input: CreateTagInput): Promise<TagListItem> {
    assertCanManageTags(actor);
    return refuseTakenName(() => db.tag.create({ data: { name: input.name }, select: tagListItemSelect }));
}

/**
 * Gives a Tag a new name, which must differ from every other Tag's, whatever the letter case. Refused when the
 * Tag was deleted meanwhile.
 */
export async function renameTag(actor: SessionUser, input: RenameTagInput): Promise<void> {
    assertCanManageTags(actor);
    const { count } = await refuseTakenName(() => db.tag.updateMany({ where: { id: input.tagId }, data: { name: input.name } }));
    if (count === 0) {
        throw new TagsError(TagsErrorCode.TAG_NOT_FOUND);
    }
}

/** Deletes a Tag. Refused when it was deleted meanwhile. */
export async function deleteTag(actor: SessionUser, tagId: string): Promise<void> {
    assertCanManageTags(actor);
    const { count } = await db.tag.deleteMany({ where: { id: tagId } });
    if (count === 0) {
        throw new TagsError(TagsErrorCode.TAG_NOT_FOUND);
    }
}
