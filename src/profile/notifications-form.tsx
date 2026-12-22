import { useSelector } from '@tanstack/react-form';
import { Column, Grid, Section, useAppForm } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { showToast } from '../components/toast';
import { runAction } from '../run-action';
import { profileErrorKey } from './profile-error-key';
import { changeNotificationsFn } from './profile.functions';
import type { NotificationsInput } from './profile.schema';

/** Turns the User's New recipes notification on or off. Each flip of the switch is saved at once. */
export function NotificationsForm({ notifications }: Readonly<{ notifications: NotificationsInput }>) {
    const { t } = useTranslation();

    const form = useAppForm({
        defaultValues: notifications,
        onSubmit: async ({ value, formApi }) => {
            const result = await runAction(() => changeNotificationsFn({ data: value }));
            if (!result.ok) {
                // The switch goes back to what is saved, without saving it again.
                formApi.setFieldValue('newRecipesNotification', !value.newRecipesNotification, { dontRunListeners: true });
                showToast('error', t(profileErrorKey(result.error)), { testId: 'profile-notifications-error' });
                return;
            }
            showToast('success', t(value.newRecipesNotification ? 'profile.notifications.on' : 'profile.notifications.off'), {
                testId: 'profile-notifications-done'
            });
        }
    });
    // Another flip waits until this one is saved, so the last one saved is the one shown.
    const saving = useSelector(form.store, (state) => state.isSubmitting);

    return (
        <Section
            title={t('profile.notifications.title')}
            hasBorder
        >
            <Grid maxRows={1}>
                <Column>
                    <form.AppField
                        name='newRecipesNotification'
                        listeners={{ onChange: () => void form.handleSubmit() }}
                    >
                        {(field) => (
                            <field.Switch
                                data-testid='profile-newRecipesNotification'
                                label={t('profile.notifications.newRecipes')}
                                disabled={saving}
                            />
                        )}
                    </form.AppField>
                </Column>
            </Grid>
        </Section>
    );
}
