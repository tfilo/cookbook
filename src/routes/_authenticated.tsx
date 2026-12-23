/* eslint-disable react-refresh/only-export-components */
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { BookmarkCircles } from '../recipes/bookmark-circles';

// Layout for every page that needs a logged-in User. Everyone else goes to login, which returns them here afterwards.
// This guards the pages only: each server function that reads or changes private data checks the session itself.
export const Route = createFileRoute('/_authenticated')({
    beforeLoad: ({ context, location }) => {
        if (!context.user) {
            throw redirect({ to: '/login', search: { redirect: location.href } });
        }
        return { user: context.user };
    },
    component: AuthenticatedLayout
});

function AuthenticatedLayout() {
    const { user } = Route.useRouteContext();
    return (
        <>
            <Outlet />
            {/* Here, not on the pages that show them, so they stay as they are while the User switches between Recipes. */}
            <BookmarkCircles userId={user.id} />
        </>
    );
}
