// Server functions for the Admin's Kategórie page. Each one resolves the session, validates its input with the shared
// schema, calls the services that manage Categories, and turns a refused operation into an error code that the page
// translates. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { toResult, type ActionResult } from '../action-result';
import type { SessionUser } from '../auth/auth.types';
import { readSessionUser } from '../auth/session-cookie.server';
import { CategoriesError, CategoriesErrorCode, isCategoriesError } from './categories.errors';
import { categoryIdSchema, createCategorySchema, renameCategorySchema } from './categories.schema';
import { createCategory, deleteCategory, listCategories, renameCategory, type CategoryListItem } from './categories.server';

/** The outcome of an action on Categories: its value, or why it was refused. */
export type CategoriesResult<T> = ActionResult<T, CategoriesErrorCode>;

/** The logged-in User acting on Categories. Without a session the request is refused like any non-Admin's. */
async function requireActor(): Promise<SessionUser> {
    const user = await readSessionUser();
    if (!user) {
        throw new CategoriesError(CategoriesErrorCode.FORBIDDEN);
    }
    return user;
}

export const listCategoriesFn = createServerFn({ method: 'GET' }).handler((): Promise<CategoriesResult<CategoryListItem[]>> =>
    toResult(isCategoriesError, async () => listCategories(await requireActor()))
);

export const createCategoryFn = createServerFn({ method: 'POST' })
    .validator(createCategorySchema)
    .handler(({ data }): Promise<CategoriesResult<CategoryListItem>> =>
        toResult(isCategoriesError, async () => createCategory(await requireActor(), data))
    );

export const renameCategoryFn = createServerFn({ method: 'POST' })
    .validator(renameCategorySchema)
    .handler(({ data }): Promise<CategoriesResult<void>> =>
        toResult(isCategoriesError, async () => renameCategory(await requireActor(), data))
    );

export const deleteCategoryFn = createServerFn({ method: 'POST' })
    .validator(categoryIdSchema)
    .handler(({ data }): Promise<CategoriesResult<void>> =>
        toResult(isCategoriesError, async () => deleteCategory(await requireActor(), data.categoryId))
    );
