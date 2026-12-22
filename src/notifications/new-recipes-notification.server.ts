import { addDays, secondsBetween } from '../calendar-date';
import { db } from '../db.server';
import { toDbDateTime } from '../date-time.server';
import { UserState } from '../generated/prisma/client';
import type { MailDeps } from '../mail/mailer.types';

/**
 * The next wall-clock date and time, strictly after `now`, at the time of day `time` (`HH:mm`), when the New recipes
 * notification is sent (ADR-0001).
 */
export function nextNotificationAt(now: string, time: string): string {
    const today = `${now.slice(0, 10)}T${time}:00`;
    return secondsBetween(now, today) > 0 ? today : addDays(today, 1);
}

/**
 * Emails the New recipes notification for the day that ends at `until`: to each Active User who has it turned on, the
 * Recipes added from the same time the day before up to `until`, oldest first, leaving out their own. A User left with
 * none gets no email. A failed email is logged and the other Users still get theirs.
 */
export async function sendNewRecipesNotifications(deps: MailDeps, until: string): Promise<void> {
    const recipes = await db.recipe.findMany({
        where: { createdAt: { gte: toDbDateTime(addDays(until, -1)), lt: toDbDateTime(until) } },
        select: { id: true, name: true, authorId: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    });
    if (recipes.length === 0) {
        return;
    }
    const users = await db.user.findMany({
        where: { state: UserState.ACTIVE, newRecipesNotification: true },
        select: { id: true, email: true },
        orderBy: { id: 'asc' }
    });
    for (const user of users) {
        const others = recipes.filter((recipe) => recipe.authorId !== user.id);
        if (others.length === 0) {
            continue;
        }
        try {
            await deps.mailer.send({
                to: user.email,
                template: 'new-recipes',
                variables: { recipes: others.map(({ id, name }) => ({ name, link: `${deps.appUrl}/recipes/${id}` })) }
            });
        } catch (error) {
            console.error(`Could not send the New recipes notification to User ${user.id}`, error);
        }
    }
}
