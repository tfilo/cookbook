/* eslint-disable react-refresh/only-export-components */
import { createFileRoute } from '@tanstack/react-router';
import { Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { ExportSection } from '../../backup/export-section';
import { canManageBackups } from '../../permissions/permissions';
import { EmailChangeForm } from '../../profile/email-change-form';
import { NotificationsForm } from '../../profile/notifications-form';
import { PasswordChangeForm } from '../../profile/password-change-form';
import { profileErrorKey } from '../../profile/profile-error-key';
import { getNotificationsFn } from '../../profile/profile.functions';
import { UsernameChangeForm } from '../../profile/username-change-form';
import { runAction } from '../../run-action';

// Profile: the logged-in User changes their own password, email and username, and which emails they get.
// An Admin also downloads a Backup here. Opened with
// the Header's Profile button.
export const Route = createFileRoute('/_authenticated/profile')({
    loader: () => runAction(() => getNotificationsFn()),
    component: ProfilePage
});

function ProfilePage() {
    const { t } = useTranslation();
    const { user } = Route.useRouteContext();
    const notifications = Route.useLoaderData();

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
            {notifications.ok ? (
                <NotificationsForm notifications={notifications.value} />
            ) : (
                <Notice
                    data-testid='profile-notifications-error'
                    variant='danger'
                >
                    {t(profileErrorKey(notifications.error))}
                </Notice>
            )}
            {canManageBackups(user) && <ExportSection />}
        </Page>
    );
}
