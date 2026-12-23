import { useRouteContext, useRouter, useRouterState } from '@tanstack/react-router';
import { Header, type MenuItem } from '@tfilo/tope-ui';
import { BookOpenIcon, FolderIcon, ScaleIcon, TagIcon, UsersIcon } from '@heroicons/react/16/solid';
import { useTranslation } from 'react-i18next';
import { logoutFn } from '../auth/auth.functions';
import { authErrorKey } from '../auth/auth-error-key';
import { runAction } from '../run-action';
import { clearBookmarks } from '../recipes/bookmarks';
import { showToast } from './toast';
import { canManageCategories, canManageTags, canManageUnits, canManageUsers } from '../permissions/permissions';
import type { FileRouteTypes } from '../routeTree.gen';

/** The app's header with the main menu, Profile and Logout. Shown only to a logged-in User. */
export function AppHeader() {
    const { t } = useTranslation();
    const router = useRouter();
    const user = useRouteContext({ from: '__root__', select: (context) => context.user });
    const pathname = useRouterState({ select: (state) => state.location.pathname });

    if (!user) {
        return null;
    }

    /** A menu item that opens `to`, and is active on it and on the pages under it. */
    const item = (label: string, icon: MenuItem['icon'], to: FileRouteTypes['to']): MenuItem => ({
        label,
        icon,
        active: to === '/' ? pathname === '/' : pathname.startsWith(to),
        onClick: () => router.navigate({ to })
    });

    // Items a User may not use are left out; their pages and server functions refuse them too. Recepty stays active on
    // the pages of its Recipes.
    const recipes = item(t('navigation.recipes'), BookOpenIcon, '/');
    const menu: MenuItem[] = [
        { ...recipes, active: recipes.active || pathname.startsWith('/recipes/') },
        ...(canManageTags(user) ? [item(t('navigation.tags'), TagIcon, '/tags')] : []),
        ...(canManageUnits(user) ? [item(t('navigation.units'), ScaleIcon, '/units')] : []),
        ...(canManageCategories(user) ? [item(t('navigation.categories'), FolderIcon, '/categories')] : []),
        ...(canManageUsers(user) ? [item(t('navigation.users'), UsersIcon, '/users')] : [])
    ];

    const handleLogout = async () => {
        const result = await runAction(() => logoutFn());
        if (!result.ok) {
            showToast('error', t(authErrorKey(result.error)), { testId: 'logout-error' });
            return;
        }
        clearBookmarks();
        // Every navigation reloads the current User, so the header disappears on the login page.
        await router.navigate({ to: '/login' });
    };

    return (
        <Header
            data-testid='header'
            menu={menu}
            onProfile={() => router.navigate({ to: '/profile' })}
            onLogout={handleLogout}
        />
    );
}
