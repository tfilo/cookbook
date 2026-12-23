import type { ReactNode } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { Content, LoadingOverlay } from '@tfilo/tope-ui';

/**
 * The area below the header where the routed page is shown. While the router loads a different page, the old one is
 * covered by a loader and cannot be used. Reloading the same page, for example after a save, or the same page with other
 * search parameters, such as Recepty searched while typing, shows no loader: the page stays usable and keeps its focus.
 */
export function PageArea({ children }: Readonly<{ children: ReactNode }>) {
    const loading = useRouterState({
        select: (state) =>
            state.status === 'pending' &&
            state.resolvedLocation !== undefined &&
            state.location.pathname !== state.resolvedLocation.pathname
    });

    return (
        <Content>
            <div className='relative pb-3xl print:pb-none'>
                <div
                    inert={loading}
                    aria-busy={loading}
                >
                    {children}
                </div>
                <LoadingOverlay
                    active={loading}
                    data-testid='page-loading'
                />
            </div>
        </Content>
    );
}
