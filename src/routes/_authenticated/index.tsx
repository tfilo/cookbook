/* eslint-disable react-refresh/only-export-components */
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from '@heroicons/react/16/solid';
import { createFileRoute, redirect, stripSearchParams, useRouter } from '@tanstack/react-router';
import { Button, Card, Flex, Grid, Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { canAddRecipe } from '../../permissions/permissions';
import { RecipeFilters } from '../../recipes/recipe-filters';
import {
    DEFAULT_RECIPE_SEARCH,
    RECIPES_PAGE_SIZE,
    recipeSearchSchema,
    withKnownChoices,
    type RecipeSearch
} from '../../recipes/recipe-search.schema';
import { recipeErrorKey } from '../../recipes/recipes.errors';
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
        const [options, page] = await Promise.all([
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
        return { options, page };
    },
    component: RecipesPage
});

/** Whether `search` is the default list: every Recipe, on page 1. */
const isEverything = ({ q, category, tags }: RecipeSearch) => q === '' && category === '' && tags.length === 0;

function RecipesPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const navigate = Route.useNavigate();
    const { user } = Route.useRouteContext();
    const search = Route.useSearch();
    const { options, page } = Route.useLoaderData();
    const showPage = (next: RecipeSearch) => navigate({ search: next });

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
            {!page.ok ? (
                <LoadError error={page.error} />
            ) : !options.ok ? (
                <LoadError error={options.error} />
            ) : page.value.total === 0 && isEverything(search) ? (
                <Notice data-testid='recipes-empty'>{t('recipes.empty')}</Notice>
            ) : (
                <>
                    <RecipeFilters
                        search={search}
                        options={options.value}
                        onSearch={(values) => showPage({ ...values, page: 1 })}
                    />
                    {page.value.recipes.length === 0 ? (
                        <Notice data-testid='recipes-no-match'>{t('recipes.noMatch')}</Notice>
                    ) : (
                        <Grid data-testid='recipes-grid'>
                            {page.value.recipes.map((recipe) => (
                                <RecipeCard
                                    key={recipe.id}
                                    recipe={recipe}
                                    onOpen={() => router.navigate({ to: '/recipes/$recipeId', params: { recipeId: recipe.id } })}
                                />
                            ))}
                        </Grid>
                    )}
                    <Pages
                        page={search.page}
                        total={page.value.total}
                        onPage={(number) => showPage({ ...search, page: number })}
                    />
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

/** The buttons to the previous and next page and which page this is, when the matches fill more than one page. */
function Pages({ page, total, onPage }: Readonly<{ page: number; total: number; onPage: (page: number) => void }>) {
    const { t } = useTranslation();
    const pages = Math.ceil(total / RECIPES_PAGE_SIZE);
    if (pages <= 1 && page === 1) {
        return null;
    }
    return (
        <Flex
            justify='center'
            data-testid='recipes-pages'
        >
            <Button
                data-testid='recipes-previous'
                variant='outline'
                icon={ChevronLeftIcon}
                disabled={page === 1}
                onClick={() => onPage(Math.max(1, Math.min(page - 1, pages)))}
            >
                {t('recipes.pages.previous')}
            </Button>
            <p data-testid='recipes-page'>{t('recipes.pages.current', { page, pages })}</p>
            <Button
                data-testid='recipes-next'
                variant='outline'
                icon={ChevronRightIcon}
                disabled={page >= pages}
                onClick={() => onPage(page + 1)}
            >
                {t('recipes.pages.next')}
            </Button>
        </Flex>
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
