// The services behind a named list (Kategórie, Značky, the Unit groups on Jednotky): an Admin lists, adds, renames and deletes its items.
import type { SessionUser } from '../auth/auth.types';
import { manageGuards } from '../manage-guards';
import { refusePrisma } from '../prisma-refusal.server';
import { NamedListError, NamedListErrorCode } from './named-list.errors';
import type { NameFormInput, RenameNamedItemInput } from './named-list.schema';

/** One row of a named list. */
export type NamedItem = { id: string; name: string };

/** The columns a NamedItem is read from. */
export const namedItemSelect = { id: true, name: true } as const;

/**
 * The Prisma table of a named list, such as `db.tag`: the operations its service uses. Its `name` column is citext
 * with a unique index, so names are unique whatever their letter case, and has the "sk-x-icu" collation, so the list
 * sorts the Slovak way.
 */
export type NamedListTable = {
    findMany(args: { select: typeof namedItemSelect; orderBy: { name: 'asc' } }): Promise<NamedItem[]>;
    create(args: { data: { name: string }; select: typeof namedItemSelect }): Promise<NamedItem>;
    updateMany(args: { where: { id: string }; data: { name: string } }): Promise<{ count: number }>;
    deleteMany(args: { where: { id: string } }): Promise<{ count: number }>;
};

/** The unique index's refusal of a name another item has, whatever its letter case: NAME_TAKEN. */
const nameTaken = { P2002: () => new NamedListError(NamedListErrorCode.NAME_TAKEN) };

/** A foreign key's refusal to delete an item that something still refers to: IN_USE. */
const itemInUse = { P2003: () => new NamedListError(NamedListErrorCode.IN_USE) };

/**
 * The services of the named list kept in `table`. Each refuses the acting User, whom the caller resolved from an
 * Active session, unless `canManage` allows them.
 */
export function namedListService(table: NamedListTable, canManage: (actor: SessionUser) => boolean) {
    const { assertCanManage, assertFound } = manageGuards(canManage, (code) => new NamedListError(NamedListErrorCode[code]));

    return {
        /** Every item, sorted by name the Slovak way: the column's collation does it. */
        async list(actor: SessionUser): Promise<NamedItem[]> {
            assertCanManage(actor);
            return table.findMany({ select: namedItemSelect, orderBy: { name: 'asc' } });
        },

        /** Adds an item. Its name must differ from every other item's, whatever the letter case. */
        async create(actor: SessionUser, input: NameFormInput): Promise<NamedItem> {
            assertCanManage(actor);
            return table
                .create({ data: { name: input.name }, select: namedItemSelect })
                .catch((error: unknown) => refusePrisma(error, nameTaken));
        },

        /** Gives an item a new name, unique like a new one's. Refused when the item was deleted meanwhile. */
        async rename(actor: SessionUser, input: RenameNamedItemInput): Promise<void> {
            assertCanManage(actor);
            assertFound(
                await table
                    .updateMany({ where: { id: input.id }, data: { name: input.name } })
                    .catch((error: unknown) => refusePrisma(error, nameTaken))
            );
        },

        /**
         * Deletes an item. Refused when it was deleted meanwhile, or while something refers to it (a foreign key with
         * RESTRICT), such as a Unit in a Unit group.
         */
        async remove(actor: SessionUser, id: string): Promise<void> {
            assertCanManage(actor);
            assertFound(await table.deleteMany({ where: { id } }).catch((error: unknown) => refusePrisma(error, itemInUse)));
        }
    };
}

export type NamedListService = ReturnType<typeof namedListService>;
