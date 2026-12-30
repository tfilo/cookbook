import { useSelector } from '@tanstack/react-form';
import { Column, Grid, Section, useAppForm } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { showToast } from '../components/toast';
import { runAction } from '../run-action';
import { profileErrorKey } from './profile-error-key';
import { changePersonalSettingsFn } from './profile.functions';
import type { PersonalSettings } from './profile.schema';

/** What the User is told once a setting is turned on or off. */
const doneKeys = {
    newRecipesNotification: { on: 'profile.settings.newRecipesOn', off: 'profile.settings.newRecipesOff' },
    compactCards: { on: 'profile.settings.compactCardsOn', off: 'profile.settings.compactCardsOff' }
} as const satisfies Record<keyof PersonalSettings, { on: string; off: string }>;

/** Turns the User's New recipes notification and Compact cards on or off. Each flip of a switch is saved at once, on its own. */
export function PersonalSettingsForm({ settings }: Readonly<{ settings: PersonalSettings }>) {
    const { t } = useTranslation();

    const form = useAppForm({
        defaultValues: settings,
        // The setting whose switch was flipped.
        onSubmitMeta: 'newRecipesNotification' as keyof PersonalSettings,
        onSubmit: async ({ value, formApi, meta: setting }) => {
            const on = value[setting];
            const result = await runAction(() => changePersonalSettingsFn({ data: { [setting]: on } }));
            if (!result.ok) {
                // The switch goes back to what is saved, without saving it again.
                formApi.setFieldValue(setting, !on, { dontRunListeners: true });
                showToast('error', t(profileErrorKey(result.error)), { testId: 'profile-settings-error' });
                return;
            }
            showToast('success', t(doneKeys[setting][on ? 'on' : 'off']), { testId: 'profile-settings-done' });
        }
    });
    // Another flip waits until this one is saved, so the last one saved is the one shown.
    const saving = useSelector(form.store, (state) => state.isSubmitting);

    return (
        <Section
            title={t('profile.settings.title')}
            hasBorder
        >
            <Grid maxRows={1}>
                <Column>
                    <form.AppField
                        name='newRecipesNotification'
                        listeners={{ onChange: () => void form.handleSubmit('newRecipesNotification') }}
                    >
                        {(field) => (
                            <field.Switch
                                data-testid='profile-newRecipesNotification'
                                label={t('profile.settings.newRecipes')}
                                disabled={saving}
                            />
                        )}
                    </form.AppField>
                </Column>
            </Grid>
            <Grid maxRows={1}>
                <Column>
                    <form.AppField
                        name='compactCards'
                        listeners={{ onChange: () => void form.handleSubmit('compactCards') }}
                    >
                        {(field) => (
                            <field.Switch
                                data-testid='profile-compactCards'
                                label={t('profile.settings.compactCards')}
                                hint={t('profile.settings.compactCardsHint')}
                                disabled={saving}
                            />
                        )}
                    </form.AppField>
                </Column>
            </Grid>
        </Section>
    );
}
