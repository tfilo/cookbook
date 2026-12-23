// What a User can do, by their Role. The one place that decides it: every server function checks it, and the user
// interface uses the same answers only to hide menu items and buttons. It runs in the browser too, so it reads nothing
// but its arguments.
import { Role } from '../generated/prisma/enums';

/** The User asking: their id and Role, as a session gives them. */
export type Actor = { id: string; role: Role };

/** The part of a Recipe that decides who may change it. */
export type AuthoredRecipe = { authorId: string };

function isAdmin(actor: Pick<Actor, 'role'>): boolean {
    return actor.role === Role.ADMIN;
}

/** Only an Admin manages Users on Používatelia. */
export function canManageUsers(actor: Pick<Actor, 'role'>): boolean {
    return isAdmin(actor);
}

/** Only an Admin manages Tags on Značky. */
export function canManageTags(actor: Pick<Actor, 'role'>): boolean {
    return isAdmin(actor);
}

/** Only an Admin manages Units and Unit groups on Jednotky. */
export function canManageUnits(actor: Pick<Actor, 'role'>): boolean {
    return isAdmin(actor);
}

/** Only an Admin manages Categories on Kategórie. */
export function canManageCategories(actor: Pick<Actor, 'role'>): boolean {
    return isAdmin(actor);
}

/** Only an Admin exports the cookbook into a Backup and imports one. */
export function canManageBackups(actor: Pick<Actor, 'role'>): boolean {
    return isAdmin(actor);
}

/** An Admin or a Creator adds Recipes; a Viewer only browses them. */
export function canAddRecipe(actor: Pick<Actor, 'role'>): boolean {
    return isAdmin(actor) || actor.role === Role.CREATOR;
}

/**
 * An Admin changes any Recipe, a Creator only one they are the Author of, and a Viewer none, not even one they added
 * while they were a Creator: the Role alone decides.
 */
export function canChangeRecipe(actor: Actor, recipe: AuthoredRecipe): boolean {
    switch (actor.role) {
        case Role.ADMIN:
            return true;
        case Role.CREATOR:
            return recipe.authorId === actor.id;
        case Role.VIEWER:
            return false;
    }
}

/** Whoever can change a Recipe may also delete it. */
export function canDeleteRecipe(actor: Actor, recipe: AuthoredRecipe): boolean {
    return canChangeRecipe(actor, recipe);
}
