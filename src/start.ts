// The app's TanStack Start configuration: what runs around every request and every server function.
import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start';
import { hideUnexpectedErrors } from './unexpected-error.server';

// TanStack Start refuses server function requests from other sites by default, but only in an app without this file, so
// the same protection is added here.
const csrfMiddleware = createCsrfMiddleware({ filter: ({ handlerType }) => handlerType === 'serverFn' });

// Wraps every server function, whether the browser calls it or a page rendered on the server.
const unexpectedErrorMiddleware = createMiddleware({ type: 'function' }).server(({ next, serverFnMeta }) =>
    hideUnexpectedErrors(`Server function ${serverFnMeta.name}`, () => next())
);

// What fails before the server function starts, such as an unknown function id or code that cannot be loaded, never
// reaches the middleware above.
const serverFnRequestMiddleware = createMiddleware().server(({ next, handlerType }) =>
    handlerType === 'serverFn' ? hideUnexpectedErrors('Server function request', async () => next()) : next()
);

export const startInstance = createStart(() => ({
    requestMiddleware: [csrfMiddleware, serverFnRequestMiddleware],
    functionMiddleware: [unexpectedErrorMiddleware]
}));
