/* eslint-disable react-refresh/only-export-components */
import { PlusIcon } from '@heroicons/react/16/solid';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { Button, createColumns, Flex, Modal, Notice, Page, Table } from '@tfilo/tope-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { tagsErrorKey } from '../../tags/tags-error-key';
import { deleteTagFn, listTagsFn } from '../../tags/tags.functions';
import type { TagListItem } from '../../tags/tags.server';
import { TagModal, type TagEditing } from '../../tags/tag-modal';
import { DeleteButton } from '../../components/delete-button';
import { showOutcome } from '../../components/toast';
import { onlyFor } from '../../permissions/page-guard';
import { canManageTags } from '../../permissions/permissions';
import { runAction } from '../../run-action';

// Značky: the Admin's list of Tags, sorted the Slovak way, with adding, renaming and deleting them.
// Each server function checks canManageTags itself.
export const Route = createFileRoute('/_authenticated/tags')({
    beforeLoad: onlyFor(canManageTags),
    loader: () => runAction(() => listTagsFn()),
    component: TagsPage
});

function TagsPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const result = Route.useLoaderData();
    const [editing, setEditing] = useState<TagEditing | null>(null);
    const [deleting, setDeleting] = useState<TagListItem | null>(null);
    const [busy, setBusy] = useState(false);

    /** Deletes a Tag, then reloads the list in every case: a refusal usually means another Admin acted first. */
    const remove = async (tag: TagListItem) => {
        setBusy(true);
        try {
            const outcome = await runAction(() => deleteTagFn({ data: { tagId: tag.id } }));
            showOutcome(
                'tags',
                outcome.ok
                    ? { kind: 'success', message: t('tags.deleted', { name: tag.name }) }
                    : { kind: 'error', message: t(tagsErrorKey(outcome.error)) }
            );
            await router.invalidate();
        } finally {
            setBusy(false);
        }
    };

    const columns = createColumns<TagListItem>([
        { header: t('tags.columns.name'), accessor: 'name' },
        {
            header: t('tags.columns.actions'),
            accessor: 'id',
            additionalClassName: 'w-none whitespace-nowrap border-l text-right sticky right-none bg-white',
            cell: (tag) => (
                <DeleteButton
                    data-testid={`tags-delete-${tag.name}`}
                    label={t('tags.delete')}
                    disabled={busy}
                    onClick={() => setDeleting(tag)}
                />
            )
        }
    ]);

    return (
        <Page
            data-testid='tags'
            title={t('tags.title')}
        >
            {result.ok ? (
                <>
                    <Flex justify='end'>
                        <Button
                            data-testid='tags-create'
                            icon={PlusIcon}
                            disabled={busy}
                            onClick={() => setEditing({ kind: 'create' })}
                        >
                            {t('tags.create')}
                        </Button>
                    </Flex>
                    {result.value.length > 0 ? (
                        <Table
                            data-testid='tags-table'
                            columns={columns}
                            data={result.value}
                            onRowClick={(tag) => {
                                if (!busy) {
                                    setEditing({ kind: 'rename', tag });
                                }
                            }}
                        />
                    ) : (
                        <Notice data-testid='tags-empty'>{t('tags.empty')}</Notice>
                    )}
                </>
            ) : (
                <Notice
                    variant='danger'
                    data-testid='tags-load-error'
                >
                    {t(tagsErrorKey(result.error))}
                </Notice>
            )}
            {editing && (
                <TagModal
                    editing={editing}
                    onCancel={() => setEditing(null)}
                    onSaved={async (message) => {
                        setEditing(null);
                        showOutcome('tags', { kind: 'success', message });
                        await router.invalidate();
                    }}
                />
            )}
            <Modal
                data-testid='tags-delete-modal'
                openModal={deleting !== null}
                variant='danger'
                title={t('tags.deleteModal.title')}
                body={t('tags.deleteModal.body', { name: deleting?.name ?? '' })}
                confirmLabel={t('tags.deleteModal.confirm')}
                onClose={async (confirm) => {
                    const tag = deleting;
                    setDeleting(null);
                    if (confirm && tag) {
                        await remove(tag);
                    }
                }}
            />
        </Page>
    );
}
