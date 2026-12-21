/* eslint-disable react-refresh/only-export-components */
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { onlyFor } from '../../../permissions/page-guard';
import { canAddRecipe } from '../../../permissions/permissions';
import { RecipeForm } from '../../../recipes/recipe-form';
import { RecipeErrorCode, recipeErrorKey } from '../../../recipes/recipes.errors';
import { getRecipeForEditFn, recipeFormOptionsFn } from '../../../recipes/recipes.functions';
import { recipeIdSchema } from '../../../recipes/recipes.schema';
import { runAction } from '../../../run-action';

// The page where an Admin changes any Recipe and a Creator one they are the Author of. A Viewer changes none, so they
// go back to Recepty; whether this Recipe is theirs, getRecipeForEditFn and updateRecipeFn check themselves.
export const Route = createFileRoute('/_authenticated/recipes/$recipeId_/edit')({
    beforeLoad: onlyFor(canAddRecipe),
    loader: async ({ params }) => {
        // An address that names no Recipe is answered like a deleted one.
        if (!recipeIdSchema.safeParse({ id: params.recipeId }).success) {
            return { ok: false, error: RecipeErrorCode.NOT_FOUND } as const;
        }
        const [values, options] = await Promise.all([
            runAction(() => getRecipeForEditFn({ data: { id: params.recipeId } })),
            runAction(() => recipeFormOptionsFn())
        ]);
        if (!values.ok) {
            return values;
        }
        return options.ok ? ({ ok: true, value: { values: values.value, options: options.value } } as const) : options;
    },
    component: EditRecipePage
});

function EditRecipePage() {
    const { t } = useTranslation();
    const router = useRouter();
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
        <Page
            data-testid='recipe-form'
            title={t('recipes.editPage.title')}
            onBack={() => router.navigate({ to: '/' })}
        >
            <Notice
                variant='danger'
                data-testid='recipe-form-load-error'
            >
                {t(recipeErrorKey(loaded.error))}
            </Notice>
        </Page>
    );
}
