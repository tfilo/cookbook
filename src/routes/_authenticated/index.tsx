/* eslint-disable react-refresh/only-export-components */
import { PencilIcon, PlusIcon } from '@heroicons/react/16/solid';
import { createFileRoute, redirect, stripSearchParams, useRouter } from '@tanstack/react-router';
import { Card, Grid, Notice, Page, TablePagination } from '@tfilo/tope-ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { canAddRecipe, canChangeRecipe } from '../../permissions/permissions';
import { RecipeFilters } from '../../recipes/recipe-filters';
import {
    DEFAULT_RECIPE_SEARCH,
    hasNoFilters,
    pageCount,
    recipeSearchSchema,
    withinPages,
    withKnownChoices,
    type RecipeSearch
} from '../../recipes/recipe-search.schema';
import { pictureUrl } from '../../recipes/pictures.schema';
import { recipeErrorKey } from '../../recipes/recipes.errors';
import { rememberRecipesSearch } from '../../recipes/recipes-return';
import { recipeFilterOptionsFn, searchRecipesFn } from '../../recipes/recipes.functions';
import type { RecipeCard as RecipeCardData } from '../../recipes/recipes.server';
import { runAction } from '../../run-action';

// Recepty: the page every User sees first after login. It lists the Recipes as cards, for every Role, searched,
// filtered, sorted and paged as its address says, so back and forward show the same list again.
export const Route = createFileRoute('/_authenticated/')({
    validateSearch: recipeSearchSchema,
    // The address names only what differs from the default list.
    search: { middlewares: [stripSearchParams(DEFAULT_RECIPE_SEARCH)] },
    loaderDeps: ({ search }) => search,
    loader: async ({ deps }) => {
        const [options, results] = await Promise.all([
            runAction(() => recipeFilterOptionsFn()),
            runAction(() => searchRecipesFn({ data: deps }))
        ]);
        if (options.ok) {
            // A link made before its Category or a Tag was deleted shows the list without them.
            const known = withKnownChoices(deps, options.value);
            if (known !== deps) {
                throw redirect({ to: '/', search: known, replace: true });
            }
        }
        // A link to a page past the last, made before Recipes were deleted or by hand, shows the last page.
        const within = results.ok ? withinPages(deps, results.value.total) : deps;
        if (within !== deps) {
            throw redirect({ to: '/', search: within, replace: true });
        }
        return { options, results };
    },
    component: RecipesPage
});

function RecipesPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const navigate = Route.useNavigate();
    const { user } = Route.useRouteContext();
    const search = Route.useSearch();
    const { options, results } = Route.useLoaderData();
    const pages = results.ok ? pageCount(results.value.total) : 1;
    const showPage = (next: RecipeSearch) => navigate({ search: next });
    // Leaving a Recipe's page, or deleting it, returns to this list.
    useEffect(() => rememberRecipesSearch(search), [search]);

    return (
        <Page
            data-testid='recipes'
            title={t('recipes.title')}
            // The add button is only for those who may add Recipes; the server refuses everyone else too.
            actions={
                canAddRecipe(user)
                    ? [{ label: t('recipes.create'), icon: PlusIcon, onClick: () => router.navigate({ to: '/recipes/new' }) }]
                    : undefined
            }
        >
            {!results.ok ? (
                <LoadError error={results.error} />
            ) : !options.ok ? (
                <LoadError error={options.error} />
            ) : results.value.total === 0 && hasNoFilters(search) ? (
                <Notice data-testid='recipes-empty'>{t('recipes.empty')}</Notice>
            ) : (
                <>
                    <RecipeFilters
                        search={search}
                        options={options.value}
                        onSearch={(values) => showPage({ ...values, page: 1 })}
                    />
                    {results.value.recipes.length === 0 ? (
                        <Notice data-testid='recipes-no-match'>{t('recipes.noMatch')}</Notice>
                    ) : (
                        <Grid data-testid='recipes-grid'>
                            {results.value.recipes.map((recipe) => (
                                <RecipeCard
                                    key={recipe.id}
                                    recipe={recipe}
                                    compact={user.compactCards}
                                    onOpen={() => router.navigate({ to: '/recipes/$recipeId', params: { recipeId: recipe.id } })}
                                    // Only those who may change it see the button; the server refuses everyone else too.
                                    onEdit={
                                        canChangeRecipe(user, recipe)
                                            ? () => router.navigate({ to: '/recipes/$recipeId/edit', params: { recipeId: recipe.id } })
                                            : undefined
                                    }
                                />
                            ))}
                        </Grid>
                    )}
                    {pages > 1 && (
                        <TablePagination
                            data-testid='recipes-pages'
                            // TablePagination counts pages from 0, the address from 1.
                            page={search.page - 1}
                            totalPages={pages}
                            onPrevPage={() => showPage({ ...search, page: search.page - 1 })}
                            onNextPage={() => showPage({ ...search, page: search.page + 1 })}
                            onPageChange={(index) => showPage({ ...search, page: index + 1 })}
                        />
                    )}
                </>
            )}
        </Page>
    );
}

/** Recepty could not be loaded. */
function LoadError({ error }: Readonly<{ error: Parameters<typeof recipeErrorKey>[0] }>) {
    const { t } = useTranslation();
    return (
        <Notice
            variant='danger'
            data-testid='recipes-load-error'
        >
            {t(recipeErrorKey(error))}
        </Notice>
    );
}

/**
 * A Recipe's card: its cover, the small first Picture, or a placeholder when it has none, its name and short
 * description. Clicking it opens the Recipe; with `onEdit`, a pencil button in its top right corner opens the form that
 * changes it. With `compact`, it is a Compact card on a small screen.
 */
function RecipeCard({
    recipe,
    compact,
    onOpen,
    onEdit
}: Readonly<{ recipe: RecipeCardData; compact: boolean; onOpen: () => void; onEdit?: () => void }>) {
    const { t } = useTranslation();
    return (
        <Card
            data-testid={`recipes-card-${recipe.id}`}
            title={recipe.name}
            description={recipe.description ?? undefined}
            imageUrl={recipe.coverId === null ? undefined : pictureUrl(recipe.coverId, 'small')}
            compactOnMobile={compact}
            onClick={onOpen}
            onAction={onEdit}
            actionIcon={PencilIcon}
            actionLabel={t('recipes.card.edit')}
        />
    );
}
