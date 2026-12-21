/* eslint-disable react-refresh/only-export-components */
import { createFileRoute, redirect } from '@tanstack/react-router';
import { Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { mayManageCatalog } from '../../permissions/permissions';

// Značky: the Admin's list of Tags. Until Tags can be managed, it shows its empty state.
export const Route = createFileRoute('/_authenticated/tags')({
    // Guards the page only; its server functions check the same permission themselves.
    beforeLoad: ({ context }) => {
        if (!mayManageCatalog(context.user)) {
            throw redirect({ to: '/' });
        }
    },
    component: TagsPage
});

function TagsPage() {
    const { t } = useTranslation();

    return (
        <Page
            data-testid='tags'
            title={t('tags.title')}
        >
            <Notice data-testid='tags-empty'>{t('tags.empty')}</Notice>
        </Page>
    );
}
