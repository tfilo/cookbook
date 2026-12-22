import { useAppForm } from '@tfilo/tope-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { modeOf, type Editing } from '../components/edit-mode';
import { FormModal } from '../components/form-modal';
import { placeRefusal } from '../form-refusal';
import { runAction } from '../run-action';
import type { NamedListResult } from './named-list-actions.server';
import type { NamedListKey } from './named-list-key';
import { NamedListErrorCode, namedListErrorKey } from './named-list.errors';
import { nameFormSchema } from './named-list.schema';
import type { NamedItem } from './named-list.server';

/** The field a refusal is about, shown under that field; any other refusal is shown in a toast. */
const fieldOfError = {
    [NamedListErrorCode.NAME_TAKEN]: 'name'
} as const;

/** What the modal does: add an item, or rename the one given. */
export type NamedItemEditing = Editing<NamedItem>;

/** How the modal saves the name: the list's server functions. */
export type NamedItemSaving = {
    create: (name: string) => Promise<NamedListResult<unknown>>;
    rename: (id: string, name: string) => Promise<NamedListResult<unknown>>;
};

/** Everything that differs between adding and renaming, decided once. */
const namedItemModeOf = (editing: NamedItemEditing, saving: NamedItemSaving) =>
    modeOf(editing, {
        change: { modal: 'renameModal', savedKey: 'renamed' } as const,
        emptyValues: { name: '' },
        valuesOf: (item: NamedItem) => ({ name: item.name }),
        create: (name: string) => saving.create(name),
        update: (item: NamedItem, name: string) => saving.rename(item.id, name)
    });

/**
 * The Admin adds an item to the named list `list`, or renames one. Rendered only while open, so the name starts empty
 * or at the item's current name. `onSaved` is told the success message to show.
 */
export function NamedItemModal({
    list,
    editing,
    saving,
    onCancel,
    onSaved
}: Readonly<{
    list: NamedListKey;
    editing: NamedItemEditing;
    saving: NamedItemSaving;
    onCancel: () => void;
    onSaved: (message: string) => Promise<void>;
}>) {
    const { t } = useTranslation();
    const toastContainerId = useId();
    const { modal, savedKey, initialValues, save } = namedItemModeOf(editing, saving);

    const form = useAppForm({
        defaultValues: initialValues,
        validators: {
            onChange: nameFormSchema
        },
        onSubmit: async ({ value, formApi }) => {
            const { name } = nameFormSchema.parse(value);
            const result = await runAction<unknown, NamedListErrorCode>(() => save(name));
            if (!result.ok) {
                placeRefusal(
                    formApi,
                    fieldOfError,
                    { error: result.error, message: t(namedListErrorKey(list)(result.error)) },
                    { testId: `${list}-modal-error`, containerId: toastContainerId }
                );
                return;
            }
            await onSaved(t(`${list}.${savedKey}`, { name }));
        }
    });

    return (
        <FormModal
            data-testid={`${list}-modal`}
            open
            title={t(`${list}.${modal}.title`)}
            confirmLabel={t(`${list}.${modal}.confirm`)}
            onSubmit={() => form.handleSubmit()}
            onCancel={onCancel}
            toastContainerId={toastContainerId}
        >
            <form.AppField name='name'>
                {(field) => (
                    <field.Input
                        data-testid={`${list}-name`}
                        label={t(`${list}.columns.name`)}
                        autoComplete='off'
                        required
                    />
                )}
            </form.AppField>
        </FormModal>
    );
}
