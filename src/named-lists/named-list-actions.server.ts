// What the server functions of a named list run: each resolves the session, calls the list's service, and turns a
// refused operation into an error code that the page translates. A list's `.functions.ts` file declares its own
// server functions, since TanStack Start finds them by their declaration, and calls these from their handlers.
import { toResult, type ActionResult } from '../action-result';
import type { SessionUser } from '../auth/auth.types';
import { requireSessionUser } from '../auth/session-cookie.server';
import { isNamedListError, NamedListError, NamedListErrorCode } from './named-list.errors';
import type { NameFormInput, RenameNamedItemInput } from './named-list.schema';
import type { NamedListService } from './named-list.server';

/** The outcome of an action on a named list: its value, or why it was refused. */
export type NamedListResult<T> = ActionResult<T, NamedListErrorCode>;

/** The logged-in User acting on a named list. Without a session the request is refused like any non-Admin's. */
const requireActor = () => requireSessionUser(() => new NamedListError(NamedListErrorCode.FORBIDDEN));

/** Runs `act` for the logged-in User, turning a refusal into its error code: for a list's own extra actions. */
export const runNamedListAction = <T>(act: (actor: SessionUser) => Promise<T>): Promise<NamedListResult<T>> =>
    toResult(isNamedListError, async () => act(await requireActor()));

/** The actions of the named list that `service` manages, for the logged-in User. */
export function namedListActions(service: NamedListService) {
    return {
        list: () => runNamedListAction((actor) => service.list(actor)),
        create: (input: NameFormInput) => runNamedListAction((actor) => service.create(actor, input)),
        rename: (input: RenameNamedItemInput) => runNamedListAction((actor) => service.rename(actor, input)),
        remove: ({ id }: { id: string }) => runNamedListAction((actor) => service.remove(actor, id))
    };
}
