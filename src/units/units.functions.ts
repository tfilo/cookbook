// Server functions for the Units on the Admin's Jednotky page. Each one resolves the session, calls the Units service,
// and turns a refused operation into an error code that the page translates. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { runForActor, type ActionResult } from '../action-result';
import type { SessionUser } from '../auth/auth.types';
import { namedItemIdSchema } from '../named-lists/named-list.schema';
import { isUnitError, UnitError, UnitErrorCode } from './units.errors';
import { unitFormSchema, updateUnitSchema } from './units.schema';
import { unitsService } from './units.server';

/** The outcome of an action on a Unit: its value, or why it was refused. */
export type UnitResult<T> = ActionResult<T, UnitErrorCode>;

/** Runs `act` for the logged-in User. Without a session the request is refused. */
const run = <T>(act: (actor: SessionUser) => Promise<T>): Promise<UnitResult<T>> =>
    runForActor(isUnitError, () => new UnitError(UnitErrorCode.UNAUTHENTICATED), act);

export const listUnitsFn = createServerFn({ method: 'GET' }).handler(() => run((actor) => unitsService.list(actor)));

export const createUnitFn = createServerFn({ method: 'POST' })
    .validator(unitFormSchema)
    .handler(({ data }) => run((actor) => unitsService.create(actor, data)));

export const updateUnitFn = createServerFn({ method: 'POST' })
    .validator(updateUnitSchema)
    .handler(({ data }) => run((actor) => unitsService.update(actor, data)));

export const deleteUnitFn = createServerFn({ method: 'POST' })
    .validator(namedItemIdSchema)
    .handler(({ data }) => run((actor) => unitsService.remove(actor, data.id)));
