import { inspect } from 'node:util';
import { isNotFound, isRedirect } from '@tanstack/react-router';
import { z } from 'zod';

/** How many levels of an error's causes and details are logged. */
const LOG_DEPTH = 6;

/** The issues of an input its schema refused, as TanStack Start puts them in the message of a plain Error. */
const validationIssuesSchema = z.array(z.object({ code: z.string(), path: z.array(z.unknown()), message: z.string() })).min(1);

function isValidationRefusal(error: unknown): boolean {
    // A plain Error only: a ZodError was thrown by the function itself, about data that is not its input.
    if (!(error instanceof Error) || Object.getPrototypeOf(error) !== Error.prototype) {
        return false;
    }
    try {
        return validationIssuesSchema.safeParse(JSON.parse(error.message)).success;
    } catch {
        return false;
    }
}

/** Whether the browser is meant to get what was thrown: a redirect, a not-found answer, a response or validation messages. */
function isMeantForBrowser(thrown: unknown): boolean {
    return thrown instanceof Response || isRedirect(thrown) || isNotFound(thrown) || isValidationRefusal(thrown);
}

/**
 * Runs `run`, the server function or the request `description` names in the log. Anything unexpected it throws, such as
 * a database error, is logged in full and replaced with a generic error, because TanStack Start sends the message of a
 * thrown error to the browser. The log has that description but not the input, which may hold a password or a token.
 * `signal` is the request's own: when the browser gives the request up, nothing failed, so that is not logged.
 */
export async function hideUnexpectedErrors<T>(description: string, run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    try {
        return await run();
    } catch (error) {
        const givenUp = signal?.aborted && error === signal.reason;
        if (givenUp || isMeantForBrowser(error)) {
            throw error;
        }
        // Printed deeper than the console does by itself, which cuts off the database's own error inside Prisma's.
        console.error(`${description} failed:`, inspect(error, { depth: LOG_DEPTH }));
        // Without the original as its cause: nothing of it may leave the server.
        // eslint-disable-next-line preserve-caught-error
        throw new Error('Internal server error');
    }
}
