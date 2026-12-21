import { useAppForm } from '@tfilo/tope-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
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
export type NamedItemEditing = { kind: 'create' } | { kind: 'rename'; item: NamedItem };

/** How the modal saves the name: the list's server functions. */
export type NamedItemSaving = {
    create: (name: string) => Promise<NamedListResult<unknown>>;
    rename: (id: string, name: string) => Promise<NamedListResult<unknown>>;
};

/** Everything that differs between adding and renaming, decided once. */
function modeOf(editing: NamedItemEditing, saving: NamedItemSaving) {
    switch (editing.kind) {
        case 'create':
            return {
                modal: 'createModal',
                savedKey: 'created',
                initialName: '',
                save: (name: string) => saving.create(name)
            } as const;
        case 'rename':
            return {
                modal: 'renameModal',
                savedKey: 'renamed',
                initialName: editing.item.name,
                save: (name: string) => saving.rename(editing.item.id, name)
            } as const;
    }
}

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
    const { modal, savedKey, initialName, save } = modeOf(editing, saving);

    const form = useAppForm({
        defaultValues: { name: initialName },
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
