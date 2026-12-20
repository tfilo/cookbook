/* eslint-disable react-refresh/only-export-components */
import { createFileRoute } from '@tanstack/react-router';
import { Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';

// Recepty: the page every User sees first after login. It lists Recipes; until there are any, it shows its empty state.
export const Route = createFileRoute('/_authenticated/')({
    component: RecipesPage
});

function RecipesPage() {
    const { t } = useTranslation();

    return (
        <Page
            data-testid='recipes'
            title={t('recipes.title')}
        >
            <Notice data-testid='recipes-empty'>{t('recipes.empty')}</Notice>
        </Page>
    );
}
