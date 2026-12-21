import { PlusIcon } from '@heroicons/react/16/solid';
import { useRouter } from '@tanstack/react-router';
import { Button, createColumns, Flex, Modal, Notice, Page, Table } from '@tfilo/tope-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DeleteButton } from '../components/delete-button';
import { showOutcome } from '../components/toast';
import { runAction, type ActionOutcome } from '../run-action';
import { NamedItemModal, type NamedItemEditing, type NamedItemSaving } from './named-item-modal';
import type { NamedListResult } from './named-list-actions.server';
import type { NamedListKey } from './named-list-key';
import { namedListErrorKey, type NamedListErrorCode } from './named-list.errors';
import type { NamedItem } from './named-list.server';

/** The list's server functions the page calls. */
export type NamedListFunctions = NamedItemSaving & {
    remove: (id: string) => Promise<NamedListResult<unknown>>;
};

type NamedListProps = Readonly<{
    list: NamedListKey;
    /** The route loader's result. */
    items: ActionOutcome<NamedItem[], NamedListErrorCode>;
    functions: NamedListFunctions;
}>;

/** The Admin's page of the named list `list`: its title and the list. */
export function NamedListPage(props: NamedListProps) {
    const { t } = useTranslation();

    return (
        <Page
            data-testid={props.list}
            title={t(`${props.list}.title`)}
        >
            <NamedList {...props} />
        </Page>
    );
}

/**
 * The named list `list`, sorted the Slovak way, with adding, renaming and deleting its items: the contents of its page,
 * or of a part of a page that shows more than one list, such as the Unit groups on Jednotky.
 */
export function NamedList({ list, items, functions }: NamedListProps) {
    const { t } = useTranslation();
    const router = useRouter();
    const errorKey = namedListErrorKey(list);
    const [editing, setEditing] = useState<NamedItemEditing | null>(null);
    const [deleting, setDeleting] = useState<NamedItem | null>(null);
    const [busy, setBusy] = useState(false);

    /** Deletes an item, then reloads the list in every case: a refusal usually means another Admin acted first. */
    const remove = async (item: NamedItem) => {
        setBusy(true);
        try {
            const outcome = await runAction(() => functions.remove(item.id));
            showOutcome(
                list,
                outcome.ok
                    ? { kind: 'success', message: t(`${list}.deleted`, { name: item.name }) }
                    : { kind: 'error', message: t(errorKey(outcome.error)) }
            );
            await router.invalidate();
        } finally {
            setBusy(false);
        }
    };

    const columns = createColumns<NamedItem>([
        { header: t(`${list}.columns.name`), accessor: 'name' },
        {
            header: t(`${list}.columns.actions`),
            accessor: 'id',
            additionalClassName: 'w-none whitespace-nowrap border-l text-right sticky right-none bg-white',
            cell: (item) => (
                <DeleteButton
                    data-testid={`${list}-delete-${item.name}`}
                    label={t(`${list}.delete`)}
                    disabled={busy}
                    onClick={() => setDeleting(item)}
                />
            )
        }
    ]);

    return (
        <>
            {items.ok ? (
                <>
                    <Flex justify='end'>
                        <Button
                            data-testid={`${list}-create`}
                            icon={PlusIcon}
                            disabled={busy}
                            onClick={() => setEditing({ kind: 'create' })}
                        >
                            {t(`${list}.create`)}
                        </Button>
                    </Flex>
                    {items.value.length > 0 ? (
                        <Table
                            data-testid={`${list}-table`}
                            columns={columns}
                            data={items.value}
                            onRowClick={(item) => {
                                if (!busy) {
                                    setEditing({ kind: 'rename', item });
                                }
                            }}
                        />
                    ) : (
                        <Notice data-testid={`${list}-empty`}>{t(`${list}.empty`)}</Notice>
                    )}
                </>
            ) : (
                <Notice
                    variant='danger'
                    data-testid={`${list}-load-error`}
                >
                    {t(errorKey(items.error))}
                </Notice>
            )}
            {editing && (
                <NamedItemModal
                    list={list}
                    editing={editing}
                    saving={functions}
                    onCancel={() => setEditing(null)}
                    onSaved={async (message) => {
                        setEditing(null);
                        showOutcome(list, { kind: 'success', message });
                        await router.invalidate();
                    }}
                />
            )}
            <Modal
                data-testid={`${list}-delete-modal`}
                openModal={deleting !== null}
                variant='danger'
                title={t(`${list}.deleteModal.title`)}
                body={t(`${list}.deleteModal.body`, { name: deleting?.name ?? '' })}
                confirmLabel={t(`${list}.deleteModal.confirm`)}
                onClose={async (confirm) => {
                    const item = deleting;
                    setDeleting(null);
                    if (confirm && item) {
                        await remove(item);
                    }
                }}
            />
        </>
    );
}
