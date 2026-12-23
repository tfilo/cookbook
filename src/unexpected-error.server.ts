import { inspect } from 'node:util';
import { isNotFound, isRedirect } from '@tanstack/react-router';
import { z } from 'zod';

/** How many levels of an error's causes and details are logged. */
const LOG_DEPTH = 6;

/** The issues of an input its schema refused, as TanStack Start puts them in the message of a plain Error. */
const validationIssuesSchema = z.array(z.object({ code: z.string(), path: z.array(z.unknown()), message: z.string() })).min(1);

function isValidationRefusal(error: unknown): boolean {
    if (!(error instanceof Error)) {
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
 * Runs the server function `functionName`. Anything unexpected it throws, such as a database error, is logged in full
 * and replaced with a generic error, because TanStack Start sends the message of a thrown error to the browser. The log
 * names the function but not its input, which may hold a password or a token.
 */
export async function hideUnexpectedErrors<T>(functionName: string, run: () => Promise<T>): Promise<T> {
    try {
        return await run();
    } catch (error) {
        if (isMeantForBrowser(error)) {
            throw error;
        }
        // Printed deeper than the console does by itself, which cuts off the database's own error inside Prisma's.
        console.error(`Server function ${functionName} failed:`, inspect(error, { depth: LOG_DEPTH }));
        // Without the original as its cause: nothing of it may leave the server.
        // eslint-disable-next-line preserve-caught-error
        throw new Error('Internal server error');
    }
}
