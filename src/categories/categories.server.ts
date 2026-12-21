// The services behind Kategórie: an Admin lists, adds, renames and deletes Categories.
import type { SessionUser } from '../auth/auth.types';
import { db } from '../db.server';
import { Prisma } from '../generated/prisma/client';
import { canManageCategories } from '../permissions/permissions';
import { CategoriesError, CategoriesErrorCode } from './categories.errors';
import type { CreateCategoryInput, RenameCategoryInput } from './categories.schema';

/** One row of Kategórie. */
export type CategoryListItem = { id: string; name: string };

const categoryListItemSelect = { id: true, name: true } as const;

/** Refuses the operation unless the acting User may manage Categories. The caller resolved them from an Active session. */
function assertCanManageCategories(actor: SessionUser) {
    if (!canManageCategories(actor)) {
        throw new CategoriesError(CategoriesErrorCode.FORBIDDEN);
    }
}

/** Every Category, for an Admin, sorted by name the Slovak way: the column's collation does it. */
export async function listCategories(actor: SessionUser): Promise<CategoryListItem[]> {
    assertCanManageCategories(actor);
    return db.category.findMany({ select: categoryListItemSelect, orderBy: { name: 'asc' } });
}

/** Turns the unique index's refusal of a name another Category has, whatever its letter case, into NAME_TAKEN. */
async function refuseTakenName<T>(write: () => Promise<T>): Promise<T> {
    try {
        return await write();
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new CategoriesError(CategoriesErrorCode.NAME_TAKEN);
        }
        throw error;
    }
}

/** Adds a Category. Its name must differ from every other Category's, whatever the letter case. */
export async function createCategory(actor: SessionUser, input: CreateCategoryInput): Promise<CategoryListItem> {
    assertCanManageCategories(actor);
    return refuseTakenName(() => db.category.create({ data: { name: input.name }, select: categoryListItemSelect }));
}

/**
 * Gives a Category a new name, which must differ from every other Category's, whatever the letter case. Refused when the
 * Category was deleted meanwhile.
 */
export async function renameCategory(actor: SessionUser, input: RenameCategoryInput): Promise<void> {
    assertCanManageCategories(actor);
    const { count } = await refuseTakenName(() => db.category.updateMany({ where: { id: input.categoryId }, data: { name: input.name } }));
    if (count === 0) {
        throw new CategoriesError(CategoriesErrorCode.CATEGORY_NOT_FOUND);
    }
}

/** Deletes a Category. Refused when it was deleted meanwhile. */
export async function deleteCategory(actor: SessionUser, categoryId: string): Promise<void> {
    assertCanManageCategories(actor);
    const { count } = await db.category.deleteMany({ where: { id: categoryId } });
    if (count === 0) {
        throw new CategoriesError(CategoriesErrorCode.CATEGORY_NOT_FOUND);
    }
}
