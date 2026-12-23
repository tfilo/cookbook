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

// An unknown function id or code that cannot be loaded fails before the server function starts, so it never reaches the
// middleware above. A request whose body cannot be read reaches neither: TanStack Start answers it by itself, with a
// message about the body the caller sent.
const serverFnRequestMiddleware = createMiddleware().server(({ next, handlerType, request }) =>
    handlerType === 'serverFn' ? hideUnexpectedErrors('Server function request', async () => next(), request.signal) : next()
);

export const startInstance = createStart(() => ({
    requestMiddleware: [csrfMiddleware, serverFnRequestMiddleware],
    functionMiddleware: [unexpectedErrorMiddleware]
}));
