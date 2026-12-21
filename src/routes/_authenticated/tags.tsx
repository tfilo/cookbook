import { createFileRoute } from '@tanstack/react-router';
import { EmptyListPage } from '../../components/empty-list-page';
import { onlyFor } from '../../permissions/page-guard';
import { canManageTags } from '../../permissions/permissions';

// Značky: the Admin's list of Tags. Until they can be managed, it shows its empty state.
// It has no server functions yet; each one added must check canManageTags itself.
export const Route = createFileRoute('/_authenticated/tags')({
    beforeLoad: onlyFor(canManageTags),
    component: () => <EmptyListPage list='tags' />
});
