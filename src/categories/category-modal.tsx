import { useAppForm } from '@tfilo/tope-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { FormModal } from '../components/form-modal';
import { placeRefusal } from '../form-refusal';
import { runAction } from '../run-action';
import { categoriesErrorKey } from './categories-error-key';
import { CategoriesErrorCode } from './categories.errors';
import { createCategoryFn, renameCategoryFn } from './categories.functions';
import { categoryNameFormSchema } from './categories.schema';
import type { CategoryListItem } from './categories.server';

/** The field a refusal is about, shown under that field; any other refusal is shown in a toast. */
const fieldOfError = {
    [CategoriesErrorCode.NAME_TAKEN]: 'name'
} as const;

/**
 * The Admin adds a Category, or renames `category`. Rendered only while open, so the name starts empty or at the
 * Category's current name. `onSaved` is told the name that was saved.
 */
export function CategoryModal({
    category,
    onCancel,
    onSaved
}: Readonly<{ category?: CategoryListItem; onCancel: () => void; onSaved: (name: string) => Promise<void> }>) {
    const { t } = useTranslation();
    const toastContainerId = useId();
    const modal = category ? 'renameModal' : 'createModal';

    const form = useAppForm({
        defaultValues: { name: category?.name ?? '' },
        validators: {
            onChange: categoryNameFormSchema
        },
        onSubmit: async ({ value, formApi }) => {
            const { name } = categoryNameFormSchema.parse(value);
            const result = await runAction<unknown, CategoriesErrorCode>(() =>
                category ? renameCategoryFn({ data: { categoryId: category.id, name } }) : createCategoryFn({ data: { name } })
            );
            if (!result.ok) {
                placeRefusal(
                    formApi,
                    fieldOfError,
                    { error: result.error, message: t(categoriesErrorKey(result.error)) },
                    { testId: 'categories-modal-error', containerId: toastContainerId }
                );
                return;
            }
            await onSaved(name);
        }
    });

    return (
        <FormModal
            data-testid='categories-modal'
            open
            title={t(`categories.${modal}.title`)}
            confirmLabel={t(`categories.${modal}.confirm`)}
            onSubmit={() => form.handleSubmit()}
            onCancel={onCancel}
            toastContainerId={toastContainerId}
        >
            <form.AppField name='name'>
                {(field) => (
                    <field.Input
                        data-testid='categories-name'
                        label={t('categories.columns.name')}
                        autoComplete='off'
                        required
                    />
                )}
            </form.AppField>
        </FormModal>
    );
}
