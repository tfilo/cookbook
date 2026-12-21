/* eslint-disable react-refresh/only-export-components */
import { PlusIcon } from '@heroicons/react/16/solid';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { Button, Card, Flex, Grid, Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { canAddRecipe } from '../../permissions/permissions';
import { recipeErrorKey } from '../../recipes/recipes.errors';
import { listRecipesFn } from '../../recipes/recipes.functions';
import type { RecipeCard as RecipeCardData } from '../../recipes/recipes.server';
import { runAction } from '../../run-action';

// Recepty: the page every User sees first after login. It lists every Recipe as a card, for every Role.
export const Route = createFileRoute('/_authenticated/')({
    loader: () => runAction(() => listRecipesFn()),
    component: RecipesPage
});

function RecipesPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const { user } = Route.useRouteContext();
    const recipes = Route.useLoaderData();

    return (
        <Page
            data-testid='recipes'
            title={t('recipes.title')}
        >
            {/* The add button is only for those who may add Recipes; the server refuses everyone else too. */}
            {canAddRecipe(user) && (
                <Flex justify='end'>
                    <Button
                        data-testid='recipes-create'
                        icon={PlusIcon}
                        onClick={() => router.navigate({ to: '/recipes/new' })}
                    >
                        {t('recipes.create')}
                    </Button>
                </Flex>
            )}
            {!recipes.ok ? (
                <Notice
                    variant='danger'
                    data-testid='recipes-load-error'
                >
                    {t(recipeErrorKey(recipes.error))}
                </Notice>
            ) : recipes.value.length === 0 ? (
                <Notice data-testid='recipes-empty'>{t('recipes.empty')}</Notice>
            ) : (
                <Grid data-testid='recipes-grid'>
                    {recipes.value.map((recipe) => (
                        <RecipeCard
                            key={recipe.id}
                            recipe={recipe}
                            onOpen={() => router.navigate({ to: '/recipes/$recipeId', params: { recipeId: recipe.id } })}
                        />
                    ))}
                </Grid>
            )}
        </Page>
    );
}

/** A Recipe's card: a placeholder picture, its name and short description. Clicking it opens the Recipe. */
function RecipeCard({ recipe, onOpen }: Readonly<{ recipe: RecipeCardData; onOpen: () => void }>) {
    return (
        <Card
            data-testid={`recipes-card-${recipe.id}`}
            title={recipe.name}
            description={recipe.description ?? undefined}
            onClick={onOpen}
        />
    );
}
