/* eslint-disable react-refresh/only-export-components */
import { createFileRoute, redirect } from '@tanstack/react-router';
import { Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { mayManageCatalog } from '../../permissions/permissions';

// Jednotky: the Admin's list of Unit groups and Units. Until they can be managed, it shows its empty state.
export const Route = createFileRoute('/_authenticated/units')({
    // Guards the page only; its server functions check the same permission themselves.
    beforeLoad: ({ context }) => {
        if (!mayManageCatalog(context.user)) {
            throw redirect({ to: '/' });
        }
    },
    component: UnitsPage
});

function UnitsPage() {
    const { t } = useTranslation();

    return (
        <Page
            data-testid='units'
            title={t('units.title')}
        >
            <Notice data-testid='units-empty'>{t('units.empty')}</Notice>
        </Page>
    );
}
