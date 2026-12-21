import { createFileRoute } from '@tanstack/react-router';
import { EmptyListPage } from '../../components/empty-list-page';
import { onlyFor } from '../../permissions/page-guard';
import { canManageCategories } from '../../permissions/permissions';

// Kategórie: the Admin's list of Categories. Until they can be managed, it shows its empty state.
// It has no server functions yet; each one added must check canManageCategories itself.
export const Route = createFileRoute('/_authenticated/categories')({
    beforeLoad: onlyFor(canManageCategories),
    component: () => <EmptyListPage list='categories' />
});
