import { createFileRoute } from '@tanstack/react-router';
import { EmptyListPage } from '../../components/empty-list-page';
import { onlyFor } from '../../permissions/page-guard';
import { canManageUnits } from '../../permissions/permissions';

// Jednotky: the Admin's list of Unit groups and Units. Until they can be managed, it shows its empty state.
// It has no server functions yet; each one added must check canManageUnits itself.
export const Route = createFileRoute('/_authenticated/units')({
    beforeLoad: onlyFor(canManageUnits),
    component: () => <EmptyListPage list='units' />
});
