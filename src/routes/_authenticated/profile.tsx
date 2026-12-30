/* eslint-disable react-refresh/only-export-components */
import { createFileRoute } from '@tanstack/react-router';
import { Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { getBackupMaxMbFn } from '../../backup/backup.functions';
import { ExportSection } from '../../backup/export-section';
import { ImportSection } from '../../backup/import-section';
import { canManageBackups } from '../../permissions/permissions';
import { EmailChangeForm } from '../../profile/email-change-form';
import { PasswordChangeForm } from '../../profile/password-change-form';
import { PersonalSettingsForm } from '../../profile/personal-settings-form';
import { profileErrorKey } from '../../profile/profile-error-key';
import { getPersonalSettingsFn } from '../../profile/profile.functions';
import { UsernameChangeForm } from '../../profile/username-change-form';
import { runAction } from '../../run-action';

// Profile: the logged-in User changes their own password, email, username and personal settings. An Admin also
// downloads a Backup here and imports one. Opened with the Header's Profile button.
export const Route = createFileRoute('/_authenticated/profile')({
    loader: async ({ context }) => {
        const [settings, backupMaxMb] = await Promise.all([
            runAction(() => getPersonalSettingsFn()),
            canManageBackups(context.user) ? runAction(() => getBackupMaxMbFn()) : null
        ]);
        return { settings, backupMaxMb };
    },
    component: ProfilePage
});

function ProfilePage() {
    const { t } = useTranslation();
    const { user } = Route.useRouteContext();
    const { settings, backupMaxMb } = Route.useLoaderData();

    return (
        <Page
            data-testid='profile'
            title={t('profile.title')}
        >
            <PasswordChangeForm username={user.username} />
            <EmailChangeForm
                username={user.username}
                email={user.email}
            />
            <UsernameChangeForm username={user.username} />
            {settings.ok ? (
                <PersonalSettingsForm settings={settings.value} />
            ) : (
                <Notice
                    data-testid='profile-settings-error'
                    variant='danger'
                >
                    {t(profileErrorKey(settings.error))}
                </Notice>
            )}
            {canManageBackups(user) && <ExportSection />}
            {backupMaxMb?.ok && <ImportSection maxMb={backupMaxMb.value} />}
            {backupMaxMb && !backupMaxMb.ok && (
                <Notice
                    data-testid='profile-import-unavailable'
                    variant='danger'
                >
                    {t('backup.import.unavailable')}
                </Notice>
            )}
        </Page>
    );
}
