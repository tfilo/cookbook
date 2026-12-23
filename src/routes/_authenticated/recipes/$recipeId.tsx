/* eslint-disable react-refresh/only-export-components */
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { recipeErrorKey } from '../../../recipes/recipes.errors';
import { getRecipeFn } from '../../../recipes/recipes.functions';
import { loadForRecipeId } from '../../../recipes/load-for-recipe-id';
import { RecipeLoadError } from '../../../recipes/recipe-load-error';
import { RecipeView } from '../../../recipes/recipe-view';
import { useBackToRecipes } from '../../../recipes/recipes-return';
import { runAction } from '../../../run-action';

// A Recipe's page, for every User (RecipeView).
// Those who may change or delete it do so in the form its card's pencil button opens on Recepty.
export const Route = createFileRoute('/_authenticated/recipes/$recipeId')({
    loader: ({ params }) => loadForRecipeId(params.recipeId, (id) => runAction(() => getRecipeFn({ data: { id } }))),
    // The Recipe's name, which is also the suggested name of a PDF it is printed to.
    head: ({ loaderData }) => (loaderData?.ok ? { meta: [{ title: loaderData.value.name }] } : {}),
    component: RecipePage
});

function RecipePage() {
    const { t } = useTranslation();
    const recipe = Route.useLoaderData();
    // Back returns to Recepty as the User left it.
    const back = useBackToRecipes();

    if (!recipe.ok) {
        return (
            <RecipeLoadError
                testId='recipe'
                message={t(recipeErrorKey(recipe.error))}
            />
        );
    }
    return (
        <RecipeView
            // Another Recipe's page starts afresh: this component stays mounted when only the id in the address changes.
            key={recipe.value.id}
            recipe={recipe.value}
            onBack={back}
        />
    );
}
