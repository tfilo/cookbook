/* eslint-disable react-refresh/only-export-components */
import { createFileRoute } from '@tanstack/react-router';
import { NamedListPage, type NamedListFunctions } from '../../named-lists/named-list-page';
import { onlyFor } from '../../permissions/page-guard';
import { canManageCategories } from '../../permissions/permissions';
import { runAction } from '../../run-action';
import { createCategoryFn, deleteCategoryFn, listCategoriesFn, renameCategoryFn } from '../../categories/categories.functions';

// Kategórie: the Admin's named list of Categories. Each server function checks canManageCategories itself.
export const Route = createFileRoute('/_authenticated/categories')({
    beforeLoad: onlyFor(canManageCategories),
    loader: () => runAction(() => listCategoriesFn()),
    component: CategoriesPage
});

const functions: NamedListFunctions = {
    create: (name) => createCategoryFn({ data: { name } }),
    rename: (id, name) => renameCategoryFn({ data: { id, name } }),
    remove: (id) => deleteCategoryFn({ data: { id } })
};

function CategoriesPage() {
    return (
        <NamedListPage
            list='categories'
            items={Route.useLoaderData()}
            functions={functions}
        />
    );
}
