/* eslint-disable react-refresh/only-export-components */
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { onlyFor } from '../../../permissions/page-guard';
import { canAddRecipe } from '../../../permissions/permissions';
import { RecipeForm } from '../../../recipes/recipe-form';
import { recipeErrorKey } from '../../../recipes/recipes.errors';
import { recipeFormOptionsFn } from '../../../recipes/recipes.functions';
import { runAction } from '../../../run-action';

// The page where a Creator or an Admin adds a Recipe. createRecipeFn checks canAddRecipe itself.
export const Route = createFileRoute('/_authenticated/recipes/new')({
    beforeLoad: onlyFor(canAddRecipe),
    loader: () => runAction(() => recipeFormOptionsFn()),
    component: NewRecipePage
});

function NewRecipePage() {
    const { t } = useTranslation();
    const router = useRouter();
    const options = Route.useLoaderData();

    if (options.ok && options.value.categories.length > 0) {
        return <RecipeForm options={options.value} />;
    }
    return (
        <Page
            data-testid='recipe-form'
            title={t('recipes.createPage.title')}
            onBack={() => router.navigate({ to: '/' })}
        >
            <Notice
                variant='danger'
                data-testid='recipe-form-load-error'
            >
                {options.ok ? t('recipes.createPage.noCategories') : t(recipeErrorKey(options.error))}
            </Notice>
        </Page>
    );
}
