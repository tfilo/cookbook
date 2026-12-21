import { useAppForm } from '@tfilo/tope-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { FormModal } from '../components/form-modal';
import { placeRefusal } from '../form-refusal';
import { Role } from '../generated/prisma/enums';
import { runAction } from '../run-action';
import { usersErrorKey } from './users-error-key';
import { UsersErrorCode } from './users.errors';
import { changeUserRoleFn } from './users.functions';
import { userRoleSchema } from './users.schema';
import type { UserListItem } from './users.server';

/** The form's only field: the Role, checked as the server function checks it. */
const roleFormSchema = userRoleSchema.pick({ role: true });

/** The field a refusal is about, shown under that field; any other refusal is shown in a toast. */
const fieldOfError = {
    [UsersErrorCode.LAST_ADMIN]: 'role'
} as const;

/**
 * The Admin chooses a User's Role: Admin, Creator or Viewer. Rendered only while a User is chosen, so the field starts
 * at that User's current Role. `onChanged` is told the Role that was saved.
 */
export function ChangeRoleModal({
    user,
    onCancel,
    onChanged
}: Readonly<{ user: UserListItem; onCancel: () => void; onChanged: (user: UserListItem, role: Role) => Promise<void> }>) {
    const { t } = useTranslation();
    const toastContainerId = useId();

    const form = useAppForm({
        defaultValues: { role: user.role as string },
        validators: {
            // A value the Select does not offer is refused under the field, so the parse below always succeeds.
            onChange: roleFormSchema
        },
        onSubmit: async ({ value, formApi }) => {
            const data = userRoleSchema.parse({ userId: user.id, role: value.role });
            const result = await runAction(() => changeUserRoleFn({ data }));
            if (!result.ok) {
                placeRefusal(
                    formApi,
                    fieldOfError,
                    { error: result.error, message: t(usersErrorKey(result.error)) },
                    { testId: 'users-role-error', containerId: toastContainerId }
                );
                return;
            }
            await onChanged(user, data.role);
        }
    });

    return (
        <FormModal
            data-testid='users-role-modal'
            open
            title={t('users.roleModal.title', { username: user.username })}
            confirmLabel={t('users.roleModal.confirm')}
            onSubmit={() => form.handleSubmit()}
            onCancel={onCancel}
            toastContainerId={toastContainerId}
        >
            <form.AppField name='role'>
                {(field) => (
                    <field.Select
                        data-testid='users-role-select'
                        label={t('users.columns.role')}
                        compact
                        required
                        options={Object.values(Role).map((role) => ({ value: role, label: t(`users.role.${role}`) }))}
                    />
                )}
            </form.AppField>
        </FormModal>
    );
}
