/* eslint-disable react-refresh/only-export-components */
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { Column, Grid, List, Notice, Page, Section } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../../../date-time-format';
import { recipeErrorKey } from '../../../recipes/recipes.errors';
import { getRecipeFn } from '../../../recipes/recipes.functions';
import { loadForRecipeId } from '../../../recipes/load-for-recipe-id';
import type { RecipeDetail } from '../../../recipes/recipes.server';
import { ingredientLine } from '../../../recipes/ingredient-line';
import { lastRecipesSearch } from '../../../recipes/recipes-return';
import { sourceLink } from '../../../recipes/source-link';
import { runAction } from '../../../run-action';

// A Recipe's page, for every User. Its short description, Category and Tags are shown only on its card on Recepty.
// Those who may change or delete it do so in the form its card's pencil button opens on Recepty.
export const Route = createFileRoute('/_authenticated/recipes/$recipeId')({
    loader: ({ params }) => loadForRecipeId(params.recipeId, (id) => runAction(() => getRecipeFn({ data: { id } }))),
    component: RecipePage
});

function RecipePage() {
    const { t } = useTranslation();
    const router = useRouter();
    const recipe = Route.useLoaderData();
    // Back returns to Recepty as the User left it.
    const back = () => router.navigate({ to: '/', search: lastRecipesSearch() });

    if (!recipe.ok) {
        return (
            <Page
                data-testid='recipe'
                onBack={back}
            >
                <Notice
                    variant='danger'
                    data-testid='recipe-load-error'
                >
                    {t(recipeErrorKey(recipe.error))}
                </Notice>
            </Page>
        );
    }
    return (
        <RecipeView
            recipe={recipe.value}
            onBack={back}
        />
    );
}

/** The Recipe's name, its Sections, its own Method, its Sources and, last, who added it and who last changed it, and when. */
function RecipeView({ recipe, onBack }: Readonly<{ recipe: RecipeDetail; onBack: () => void }>) {
    const { t } = useTranslation();

    return (
        <Page
            data-testid='recipe'
            title={recipe.name}
            onBack={onBack}
        >
            {recipe.sections.map((section, index) => (
                // Sections are shown in their saved order, which does not change on this page.
                <Section
                    key={index}
                    title={section.name}
                >
                    {section.ingredients.length > 0 && (
                        <List
                            data-testid={`recipe-section-${index}-ingredients`}
                            items={section.ingredients.map(ingredientLine)}
                        />
                    )}
                    {section.method !== null && (
                        // Kept exactly as typed: line breaks and empty lines included.
                        <p
                            data-testid={`recipe-section-${index}-method`}
                            className='wrap-anywhere whitespace-pre-wrap'
                        >
                            {section.method}
                        </p>
                    )}
                </Section>
            ))}
            {recipe.method !== null && (
                <Section title={t('recipes.detail.method')}>
                    {/* Kept exactly as typed: line breaks and empty lines included. */}
                    <p
                        data-testid='recipe-method'
                        className='wrap-anywhere whitespace-pre-wrap'
                    >
                        {recipe.method}
                    </p>
                </Section>
            )}
            {recipe.sources.length > 0 && (
                <Section title={t('recipes.detail.sources')}>
                    <List
                        data-testid='recipe-sources'
                        items={recipe.sources.map((source, index) => (
                            // A Source has no identity of its own: its position is its key.
                            <SourceText
                                key={index}
                                source={source}
                                testId={`recipe-source-${index}`}
                            />
                        ))}
                    />
                </Section>
            )}
            <Grid maxRows={2}>
                <Column>
                    <p data-testid='recipe-author'>
                        <span className='text-secondary'>{t('recipes.detail.author')}: </span>
                        {t('recipes.detail.byAt', { username: recipe.author, dateTime: formatDateTime(recipe.createdAt) })}
                    </p>
                </Column>
                <Column>
                    <p data-testid='recipe-editor'>
                        <span className='text-secondary'>{t('recipes.detail.editor')}: </span>
                        {t('recipes.detail.byAt', { username: recipe.editor, dateTime: formatDateTime(recipe.updatedAt) })}
                    </p>
                </Column>
            </Grid>
        </Page>
    );
}

/** A Source: a link opening in a new tab when it is a web address (sourceLink), otherwise plain text. */
function SourceText({ source, testId }: Readonly<{ source: string; testId: string }>) {
    const href = sourceLink(source);
    if (href === null) {
        return (
            <span
                data-testid={testId}
                className='wrap-anywhere'
            >
                {source}
            </span>
        );
    }
    return (
        <a
            data-testid={testId}
            href={href}
            target='_blank'
            rel='noopener noreferrer'
            className='wrap-anywhere text-primary underline'
        >
            {source}
        </a>
    );
}
