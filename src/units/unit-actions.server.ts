// What the Units server functions run: each resolves the session, calls the Units service, and turns a refused
// operation into an error code that the page translates.
import { toResult, type ActionResult } from '../action-result';
import type { SessionUser } from '../auth/auth.types';
import { requireSessionUser } from '../auth/session-cookie.server';
import { isUnitError, UnitError, UnitErrorCode } from './units.errors';
import type { UnitFormInput, UpdateUnitInput } from './units.schema';
import { unitsService } from './units.server';

/** The outcome of an action on a Unit: its value, or why it was refused. */
export type UnitResult<T> = ActionResult<T, UnitErrorCode>;

/** Runs `act` for the logged-in User. Without a session the request is refused like any non-Admin's. */
function run<T>(act: (actor: SessionUser) => Promise<T>): Promise<UnitResult<T>> {
    return toResult(isUnitError, async () => act(await requireSessionUser(() => new UnitError(UnitErrorCode.FORBIDDEN))));
}

export const unitActions = {
    list: () => run((actor) => unitsService.list(actor)),
    create: (input: UnitFormInput) => run((actor) => unitsService.create(actor, input)),
    update: (input: UpdateUnitInput) => run((actor) => unitsService.update(actor, input)),
    remove: ({ id }: { id: string }) => run((actor) => unitsService.remove(actor, id))
};
