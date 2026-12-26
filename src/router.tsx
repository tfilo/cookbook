// First, because the routes make Zod schemas as they are imported.
import './zod-config';
import { createRouter } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { QueryClient, QueryCache } from '@tanstack/react-query';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import { RouteErrorPage } from './components/route-pages';
import { routeTree } from './routeTree.gen';

// The server makes a router for each request, so every page has its own nonce. TanStack Router puts it on the page's inline
// scripts, and the root route in the Content-Security-Policy header.
const ssrOptions = createIsomorphicFn().server(() => ({ nonce: crypto.randomUUID() }));

export function getRouter() {
    const queryClient = new QueryClient({
        queryCache: new QueryCache(),
        defaultOptions: {
            queries: { staleTime: 30_000 }
        }
    });

    const router = createRouter({
        routeTree,
        context: { queryClient },
        scrollRestoration: true,
        defaultPreload: 'intent',
        defaultPreloadStaleTime: 0,
        // Here, not on the root route: the server shows the failed route's own error page or this one, never its parent's.
        defaultErrorComponent: RouteErrorPage,
        ssr: ssrOptions()
    });

    setupRouterSsrQueryIntegration({
        router,
        queryClient
    });

    return router;
}
