// What a User may do, by their Role. The one place that decides it: every server function checks it, and the user
// interface uses the same answers only to hide menu items and buttons. It runs in the browser too, so it reads nothing
// but its arguments.
import { Role } from '../generated/prisma/enums';

/** The User asking: their id and Role, as a session gives them. */
export type Actor = { id: string; role: Role };

/** The part of a Recipe that decides who may change it. */
export type AuthoredRecipe = { authorId: string };

/** Only an Admin manages Users on Používatelia. */
export function mayManageUsers(actor: Pick<Actor, 'role'>): boolean {
    return actor.role === Role.ADMIN;
}

/** Only an Admin manages Tags (Značky), Categories (Kategórie), Units and Unit groups (Jednotky). */
export function mayManageCatalog(actor: Pick<Actor, 'role'>): boolean {
    return actor.role === Role.ADMIN;
}

/** An Admin or a Creator adds Recipes; a Viewer only browses them. */
export function mayAddRecipe(actor: Pick<Actor, 'role'>): boolean {
    return actor.role === Role.ADMIN || actor.role === Role.CREATOR;
}

/**
 * An Admin changes any Recipe, a Creator only one they are the Author of, and a Viewer none, not even one they added
 * while they were a Creator: the Role alone decides.
 */
export function mayChangeRecipe(actor: Actor, recipe: AuthoredRecipe): boolean {
    switch (actor.role) {
        case Role.ADMIN:
            return true;
        case Role.CREATOR:
            return recipe.authorId === actor.id;
        case Role.VIEWER:
            return false;
    }
}

/** Whoever may change a Recipe may also delete it. */
export function mayDeleteRecipe(actor: Actor, recipe: AuthoredRecipe): boolean {
    return mayChangeRecipe(actor, recipe);
}
