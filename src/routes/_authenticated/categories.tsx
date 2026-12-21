/* eslint-disable react-refresh/only-export-components */
import { createFileRoute, redirect } from '@tanstack/react-router';
import { Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { mayManageCatalog } from '../../permissions/permissions';

// Kategórie: the Admin's list of Categories. Until Categories can be managed, it shows its empty state.
export const Route = createFileRoute('/_authenticated/categories')({
    // Guards the page only; its server functions check the same permission themselves.
    beforeLoad: ({ context }) => {
        if (!mayManageCatalog(context.user)) {
            throw redirect({ to: '/' });
        }
    },
    component: CategoriesPage
});

function CategoriesPage() {
    const { t } = useTranslation();

    return (
        <Page
            data-testid='categories'
            title={t('categories.title')}
        >
            <Notice data-testid='categories-empty'>{t('categories.empty')}</Notice>
        </Page>
    );
}
