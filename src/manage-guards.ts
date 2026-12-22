// The checks shared by the services an Admin manages a list with: the named lists and the Units.

/** The refusals the checks make, as each module names them. */
export type ManageRefusal = 'FORBIDDEN' | 'NOT_FOUND';

/**
 * The checks of a list that only those `canManage` allows may change, refusing with the module's error `refuse` makes:
 * `assertCanManage` refuses the acting User (FORBIDDEN), `assertFound` a write that touched no row because its row was
 * deleted meanwhile (NOT_FOUND).
 */
export function manageGuards<Actor>(canManage: (actor: Actor) => boolean, refuse: (code: ManageRefusal) => Error) {
    return {
        assertCanManage(actor: Actor): void {
            if (!canManage(actor)) {
                throw refuse('FORBIDDEN');
            }
        },
        assertFound({ count }: { count: number }): void {
            if (count === 0) {
                throw refuse('NOT_FOUND');
            }
        }
    };
}
