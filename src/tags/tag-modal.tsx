import { useAppForm } from '@tfilo/tope-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { FormModal } from '../components/form-modal';
import { placeRefusal } from '../form-refusal';
import { runAction } from '../run-action';
import { tagsErrorKey } from './tags-error-key';
import { TagsErrorCode } from './tags.errors';
import { createTagFn, renameTagFn } from './tags.functions';
import { tagNameFormSchema } from './tags.schema';
import type { TagListItem } from './tags.server';

/** The field a refusal is about, shown under that field; any other refusal is shown in a toast. */
const fieldOfError = {
    [TagsErrorCode.NAME_TAKEN]: 'name'
} as const;

/** What the modal does: add a Tag, or rename the one given. */
export type TagEditing = { kind: 'create' } | { kind: 'rename'; tag: TagListItem };

/** Everything that differs between adding and renaming, decided once. */
function modeOf(editing: TagEditing) {
    switch (editing.kind) {
        case 'create':
            return {
                modal: 'createModal',
                savedKey: 'tags.created',
                initialName: '',
                save: (name: string) => createTagFn({ data: { name } })
            } as const;
        case 'rename':
            return {
                modal: 'renameModal',
                savedKey: 'tags.renamed',
                initialName: editing.tag.name,
                save: (name: string) => renameTagFn({ data: { tagId: editing.tag.id, name } })
            } as const;
    }
}

/**
 * The Admin adds a Tag, or renames one. Rendered only while open, so the name starts empty or at the Tag's
 * current name. `onSaved` is told the success message to show.
 */
export function TagModal({
    editing,
    onCancel,
    onSaved
}: Readonly<{ editing: TagEditing; onCancel: () => void; onSaved: (message: string) => Promise<void> }>) {
    const { t } = useTranslation();
    const toastContainerId = useId();
    const { modal, savedKey, initialName, save } = modeOf(editing);

    const form = useAppForm({
        defaultValues: { name: initialName },
        validators: {
            onChange: tagNameFormSchema
        },
        onSubmit: async ({ value, formApi }) => {
            const { name } = tagNameFormSchema.parse(value);
            const result = await runAction<unknown, TagsErrorCode>(() => save(name));
            if (!result.ok) {
                placeRefusal(
                    formApi,
                    fieldOfError,
                    { error: result.error, message: t(tagsErrorKey(result.error)) },
                    { testId: 'tags-modal-error', containerId: toastContainerId }
                );
                return;
            }
            await onSaved(t(savedKey, { name }));
        }
    });

    return (
        <FormModal
            data-testid='tags-modal'
            open
            title={t(`tags.${modal}.title`)}
            confirmLabel={t(`tags.${modal}.confirm`)}
            onSubmit={() => form.handleSubmit()}
            onCancel={onCancel}
            toastContainerId={toastContainerId}
        >
            <form.AppField name='name'>
                {(field) => (
                    <field.Input
                        data-testid='tags-name'
                        label={t('tags.columns.name')}
                        autoComplete='off'
                        required
                    />
                )}
            </form.AppField>
        </FormModal>
    );
}
