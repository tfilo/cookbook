/* eslint-disable react-refresh/only-export-components */
import { createFileRoute } from '@tanstack/react-router';
import { NamedListPage, type NamedListFunctions } from '../../named-lists/named-list-page';
import { onlyFor } from '../../permissions/page-guard';
import { canManageTags } from '../../permissions/permissions';
import { runAction } from '../../run-action';
import { countTagRecipesFn, createTagFn, deleteTagFn, listTagsFn, renameTagFn } from '../../tags/tags.functions';

// Značky: the Admin's named list of Tags. Each server function checks canManageTags itself.
export const Route = createFileRoute('/_authenticated/tags')({
    beforeLoad: onlyFor(canManageTags),
    loader: () => runAction(() => listTagsFn()),
    component: TagsPage
});

const functions: NamedListFunctions = {
    create: (name) => createTagFn({ data: { name } }),
    rename: (id, name) => renameTagFn({ data: { id, name } }),
    remove: (id) => deleteTagFn({ data: { id } }),
    countRecipes: (id) => countTagRecipesFn({ data: { id } })
};

function TagsPage() {
    return (
        <NamedListPage
            list='tags'
            items={Route.useLoaderData()}
            functions={functions}
        />
    );
}
