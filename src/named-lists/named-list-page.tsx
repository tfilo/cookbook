import { PlusIcon } from '@heroicons/react/16/solid';
import { useRouter } from '@tanstack/react-router';
import { Button, createColumns, Flex, Notice, Page, Table } from '@tfilo/tope-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DeleteButton } from '../components/delete-button';
import { DeleteModal } from '../components/delete-modal';
import { useDeleteConfirmation } from '../components/use-delete-confirmation';
import { showOutcome } from '../components/toast';
import { runAction, type ActionOutcome } from '../run-action';
import { NamedItemModal, type NamedItemEditing, type NamedItemSaving } from './named-item-modal';
import type { NamedListResult } from './named-list-actions.server';
import type { NamedListKey } from './named-list-key';
import { namedListErrorKey, type NamedListErrorCode } from './named-list.errors';
import type { NamedItem } from './named-list.server';
import { ACTIONS_COLUMN_CLASS } from '../components/actions-column';

/** The list's server functions the page calls. */
export type NamedListFunctions = NamedItemSaving & {
    remove: (id: string) => Promise<NamedListResult<unknown>>;
    /**
     * How many Recipes use an item, for a list whose items deleting removes from Recipes, such as Tags: the question
     * before deleting says how many. Without it, the question names only the item.
     */
    countRecipes?: (id: string) => Promise<NamedListResult<number>>;
};

/** The item the User asked to delete, and how many Recipes use it when the list counts them. */
type Deleting = { item: NamedItem; uses: number };

type NamedListProps = Readonly<{
    list: NamedListKey;
    /** The route loader's result. */
    items: ActionOutcome<NamedItem[], NamedListErrorCode>;
    functions: NamedListFunctions;
}>;

/** The Admin's page of the named list `list`: its title with the add button, and the list. */
export function NamedListPage(props: NamedListProps) {
    const { list, items } = props;
    const { t } = useTranslation();
    const state = useNamedList(props);

    return (
        <Page
            data-testid={list}
            title={t(`${list}.title`)}
            actions={
                items.ok ? [{ label: t(`${list}.create`), icon: PlusIcon, disabled: state.busy, onClick: state.startCreating }] : undefined
            }
        >
            <NamedListContent
                {...props}
                state={state}
            />
        </Page>
    );
}

/**
 * The named list `list` with its add button above it, for a part of a page that shows more than one list, such as the
 * Unit groups on Jednotky.
 */
export function NamedList(props: NamedListProps) {
    const { list, items } = props;
    const { t } = useTranslation();
    const state = useNamedList(props);

    return (
        <>
            {items.ok && (
                <Flex justify='end'>
                    <Button
                        data-testid={`${list}-create`}
                        icon={PlusIcon}
                        disabled={state.busy}
                        onClick={state.startCreating}
                    >
                        {t(`${list}.create`)}
                    </Button>
                </Flex>
            )}
            <NamedListContent
                {...props}
                state={state}
            />
        </>
    );
}

/** What the add button shares with the list: the item being added or renamed, the delete question, and whether an action runs. */
function useNamedList({ list, functions }: NamedListProps) {
    const { t } = useTranslation();
    const errorKey = namedListErrorKey(list);
    const [editing, setEditing] = useState<NamedItemEditing | null>(null);
    const confirmation = useDeleteConfirmation({
        page: list,
        remove: ({ item }: Deleting) => functions.remove(item.id),
        deletedMessage: ({ item }) => t(`${list}.deleted`, { name: item.name }),
        errorMessage: (error: NamedListErrorCode | 'UNEXPECTED') => t(errorKey(error))
    });

    return { editing, setEditing, startCreating: () => setEditing({ kind: 'create' }), confirmation, busy: confirmation.busy };
}

/** The items of the named list `list`, sorted the Slovak way, with renaming and deleting them, and the modals. */
function NamedListContent({ list, items, functions, state }: NamedListProps & Readonly<{ state: ReturnType<typeof useNamedList> }>) {
    const { t } = useTranslation();
    const router = useRouter();
    const errorKey = namedListErrorKey(list);
    const { editing, setEditing, confirmation, busy } = state;
    const { setBusy, askToDelete: openDeleteQuestion } = confirmation;

    /** Asks before deleting an item, saying how many Recipes use it when the list counts them. */
    const askToDelete = async (item: NamedItem) => {
        if (!functions.countRecipes) {
            openDeleteQuestion({ item, uses: 0 });
            return;
        }
        const countRecipes = functions.countRecipes;
        setBusy(true);
        try {
            const outcome = await runAction(() => countRecipes(item.id));
            if (outcome.ok) {
                openDeleteQuestion({ item, uses: outcome.value });
            } else {
                showOutcome(list, { kind: 'error', message: t(errorKey(outcome.error)) });
            }
        } finally {
            setBusy(false);
        }
    };

    const columns = createColumns<NamedItem>([
        { header: t(`${list}.columns.name`), accessor: 'name' },
        {
            header: t(`${list}.columns.actions`),
            accessor: 'id',
            additionalClassName: ACTIONS_COLUMN_CLASS,
            cell: (item) => (
                <DeleteButton
                    data-testid={`${list}-delete-${item.name}`}
                    label={t(`${list}.delete`)}
                    disabled={busy}
                    onClick={() => void askToDelete(item)}
                />
            )
        }
    ]);

    return (
        <>
            {items.ok ? (
                items.value.length > 0 ? (
                    <Table
                        data-testid={`${list}-table`}
                        columns={columns}
                        data={items.value}
                        onRowClick={(item) => {
                            if (!busy) {
                                setEditing({ kind: 'change', item });
                            }
                        }}
                    />
                ) : (
                    <Notice data-testid={`${list}-empty`}>{t(`${list}.empty`)}</Notice>
                )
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
            <DeleteModal
                data-testid={`${list}-delete-modal`}
                confirmation={confirmation}
                title={t(`${list}.deleteModal.title`)}
                body={({ item, uses }) =>
                    uses > 0
                        ? t(`${list}.deleteModal.bodyInUse`, { name: item.name, count: uses })
                        : t(`${list}.deleteModal.body`, { name: item.name })
                }
                confirmLabel={t(`${list}.deleteModal.confirm`)}
            />
        </>
    );
}
