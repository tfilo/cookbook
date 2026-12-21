/* eslint-disable react-refresh/only-export-components */
import { PlusIcon } from '@heroicons/react/16/solid';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { Button, createColumns, Flex, Modal, Notice, Page, Table } from '@tfilo/tope-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { categoriesErrorKey } from '../../categories/categories-error-key';
import { deleteCategoryFn, listCategoriesFn } from '../../categories/categories.functions';
import type { CategoryListItem } from '../../categories/categories.server';
import { CategoryModal } from '../../categories/category-modal';
import { DeleteButton } from '../../components/delete-button';
import { showOutcome } from '../../components/toast';
import { onlyFor } from '../../permissions/page-guard';
import { canManageCategories } from '../../permissions/permissions';
import { runAction } from '../../run-action';

// Kategórie: the Admin's list of Categories, sorted the Slovak way, with adding, renaming and deleting them.
// Each server function checks canManageCategories itself.
export const Route = createFileRoute('/_authenticated/categories')({
    beforeLoad: onlyFor(canManageCategories),
    loader: () => runAction(() => listCategoriesFn()),
    component: CategoriesPage
});

/** What the open modal does: add a Category, or rename the one given. */
type Editing = { kind: 'create' } | { kind: 'rename'; category: CategoryListItem };

function CategoriesPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const result = Route.useLoaderData();
    const [editing, setEditing] = useState<Editing | null>(null);
    const [deleting, setDeleting] = useState<CategoryListItem | null>(null);
    const [busy, setBusy] = useState(false);

    /** Deletes a Category, then reloads the list in every case: a refusal usually means another Admin acted first. */
    const remove = async (category: CategoryListItem) => {
        setBusy(true);
        try {
            const outcome = await runAction(() => deleteCategoryFn({ data: { categoryId: category.id } }));
            showOutcome(
                'categories',
                outcome.ok
                    ? { kind: 'success', message: t('categories.deleted', { name: category.name }) }
                    : { kind: 'error', message: t(categoriesErrorKey(outcome.error)) }
            );
            await router.invalidate();
        } finally {
            setBusy(false);
        }
    };

    const columns = createColumns<CategoryListItem>([
        { header: t('categories.columns.name'), accessor: 'name' },
        {
            header: t('categories.columns.actions'),
            accessor: 'id',
            additionalClassName: 'w-none whitespace-nowrap border-l text-right sticky right-none bg-white',
            cell: (category) => (
                <DeleteButton
                    data-testid={`categories-delete-${category.name}`}
                    label={t('categories.delete')}
                    disabled={busy}
                    onClick={() => setDeleting(category)}
                />
            )
        }
    ]);

    return (
        <Page
            data-testid='categories'
            title={t('categories.title')}
        >
            {result.ok ? (
                <>
                    <Flex justify='end'>
                        <Button
                            data-testid='categories-create'
                            icon={PlusIcon}
                            disabled={busy}
                            onClick={() => setEditing({ kind: 'create' })}
                        >
                            {t('categories.create')}
                        </Button>
                    </Flex>
                    {result.value.length > 0 ? (
                        <Table
                            data-testid='categories-table'
                            columns={columns}
                            data={result.value}
                            onRowClick={(category) => {
                                if (!busy) {
                                    setEditing({ kind: 'rename', category });
                                }
                            }}
                        />
                    ) : (
                        <Notice data-testid='categories-empty'>{t('categories.empty')}</Notice>
                    )}
                </>
            ) : (
                <Notice
                    variant='danger'
                    data-testid='categories-load-error'
                >
                    {t(categoriesErrorKey(result.error))}
                </Notice>
            )}
            {editing && (
                <CategoryModal
                    category={editing.kind === 'rename' ? editing.category : undefined}
                    onCancel={() => setEditing(null)}
                    onSaved={async (name) => {
                        setEditing(null);
                        showOutcome('categories', {
                            kind: 'success',
                            message: t(editing.kind === 'rename' ? 'categories.renamed' : 'categories.created', { name })
                        });
                        await router.invalidate();
                    }}
                />
            )}
            <Modal
                data-testid='categories-delete-modal'
                openModal={deleting !== null}
                variant='danger'
                title={t('categories.deleteModal.title')}
                body={t('categories.deleteModal.body', { name: deleting?.name ?? '' })}
                confirmLabel={t('categories.deleteModal.confirm')}
                onClose={async (confirm) => {
                    const category = deleting;
                    setDeleting(null);
                    if (confirm && category) {
                        await remove(category);
                    }
                }}
            />
        </Page>
    );
}
