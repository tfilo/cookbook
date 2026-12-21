// The services behind a named list (Kategórie, Značky, the Unit groups on Jednotky): an Admin lists, adds, renames and deletes its items.
import type { SessionUser } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { NamedListError, NamedListErrorCode } from './named-list.errors';
import type { NameFormInput, RenameNamedItemInput } from './named-list.schema';

/** One row of a named list. */
export type NamedItem = { id: string; name: string };

const namedItemSelect = { id: true, name: true } as const;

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

/** Turns the unique index's refusal of a name another item has, whatever its letter case, into NAME_TAKEN. */
async function refuseTakenName<T>(write: () => Promise<T>): Promise<T> {
    try {
        return await write();
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new NamedListError(NamedListErrorCode.NAME_TAKEN);
        }
        throw error;
    }
}

/** Turns a foreign key's refusal to delete an item that something still refers to into IN_USE. */
async function refuseItemInUse<T>(remove: () => Promise<T>): Promise<T> {
    try {
        return await remove();
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
            throw new NamedListError(NamedListErrorCode.IN_USE);
        }
        throw error;
    }
}

/**
 * The services of the named list kept in `table`. Each refuses the acting User, whom the caller resolved from an
 * Active session, unless `canManage` allows them.
 */
export function namedListService(table: NamedListTable, canManage: (actor: SessionUser) => boolean) {
    function assertCanManage(actor: SessionUser) {
        if (!canManage(actor)) {
            throw new NamedListError(NamedListErrorCode.FORBIDDEN);
        }
    }

    /** Refuses with NOT_FOUND when a write touched no row: the item was deleted meanwhile. */
    function assertFound({ count }: { count: number }) {
        if (count === 0) {
            throw new NamedListError(NamedListErrorCode.NOT_FOUND);
        }
    }

    return {
        /** Every item, sorted by name the Slovak way: the column's collation does it. */
        async list(actor: SessionUser): Promise<NamedItem[]> {
            assertCanManage(actor);
            return table.findMany({ select: namedItemSelect, orderBy: { name: 'asc' } });
        },

        /** Adds an item. Its name must differ from every other item's, whatever the letter case. */
        async create(actor: SessionUser, input: NameFormInput): Promise<NamedItem> {
            assertCanManage(actor);
            return refuseTakenName(() => table.create({ data: { name: input.name }, select: namedItemSelect }));
        },

        /** Gives an item a new name, unique like a new one's. Refused when the item was deleted meanwhile. */
        async rename(actor: SessionUser, input: RenameNamedItemInput): Promise<void> {
            assertCanManage(actor);
            assertFound(await refuseTakenName(() => table.updateMany({ where: { id: input.id }, data: { name: input.name } })));
        },

        /**
         * Deletes an item. Refused when it was deleted meanwhile, or while something refers to it (a foreign key with
         * RESTRICT), such as a Unit in a Unit group.
         */
        async remove(actor: SessionUser, id: string): Promise<void> {
            assertCanManage(actor);
            assertFound(await refuseItemInUse(() => table.deleteMany({ where: { id } })));
        }
    };
}

export type NamedListService = ReturnType<typeof namedListService>;
