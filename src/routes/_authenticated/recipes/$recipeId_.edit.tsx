/* eslint-disable react-refresh/only-export-components */
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { onlyFor } from '../../../permissions/page-guard';
import { canAddRecipe } from '../../../permissions/permissions';
import { RecipeForm } from '../../../recipes/recipe-form';
import { loadForRecipeId } from '../../../recipes/load-for-recipe-id';
import { RecipeLoadError } from '../../../recipes/recipe-load-error';
import { recipeErrorKey } from '../../../recipes/recipes.errors';
import { getRecipeForEditFn, recipeFormOptionsFn } from '../../../recipes/recipes.functions';
import { runAction } from '../../../run-action';

// The page where an Admin changes any Recipe and a Creator one they are the Author of. A Viewer changes none, so they
// go back to Recepty; whether this Recipe is theirs, getRecipeForEditFn and updateRecipeFn check themselves.
export const Route = createFileRoute('/_authenticated/recipes/$recipeId_/edit')({
    beforeLoad: onlyFor(canAddRecipe),
    loader: ({ params }) =>
        loadForRecipeId(params.recipeId, async (id) => {
            const [values, options] = await Promise.all([
                runAction(() => getRecipeForEditFn({ data: { id } })),
                runAction(() => recipeFormOptionsFn())
            ]);
            if (!values.ok) {
                return values;
            }
            return options.ok ? ({ ok: true, value: { values: values.value, options: options.value } } as const) : options;
        }),
    component: EditRecipePage
});

function EditRecipePage() {
    const { t } = useTranslation();
    const { recipeId } = Route.useParams();
    const loaded = Route.useLoaderData();

    if (loaded.ok) {
        return (
            <RecipeForm
                options={loaded.value.options}
                recipe={{ id: recipeId, values: loaded.value.values }}
            />
        );
    }
    return (
        <RecipeLoadError
            testId='recipe-form'
            title={t('recipes.editPage.title')}
            message={t(recipeErrorKey(loaded.error))}
        />
    );
}
