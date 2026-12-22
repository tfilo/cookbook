import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_URL, mailSetup } from '../../test/in-memory-mailer';
import { recipeInput } from '../../test/recipe-fixtures';
import { createTestUser } from '../../test/test-user';
import type { SessionUser } from '../auth/auth.types';
import { categoriesService } from '../categories/categories.server';
import { db } from '../db.server';
import { Role, UserState } from '../generated/prisma/client';
import { recipesService } from '../recipes/recipes.server';
import { nextNotificationAt, sendNewRecipesNotifications } from './new-recipes-notification.server';

const UNTIL = '2026-12-22T18:00:00';
const DAY_BEFORE = '2026-12-21T18:00:00';

afterEach(() => {
    vi.restoreAllMocks();
});

/** An Admin, the Category Polievky, and a Recipe named `name` added by `author` at `at`. */
async function setUp() {
    const admin = await createTestUser('jana', DAY_BEFORE, { role: Role.ADMIN });
    const soups = await categoriesService.create(admin, { name: 'Polievky' });
    const add = async (author: SessionUser, name: string, at: string) =>
        (await recipesService.create(author, recipeInput(soups.id, { name }), at)).id;
    return { admin, add };
}

/** Who got which Recipe names, by email. */
function received(sent: ReturnType<typeof mailSetup>['mailer']['sent']) {
    return Object.fromEntries(
        sent.map((email) => [email.to, email.template === 'new-recipes' ? email.variables.recipes.map((recipe) => recipe.name) : []])
    );
}

describe('sendNewRecipesNotifications', () => {
    it('emails each other User the Recipes added in the day up to the time, oldest first, each linking to it', async () => {
        const { admin, add } = await setUp();
        const peter = await createTestUser('peter', DAY_BEFORE, { role: Role.CREATOR });
        const eva = await createTestUser('eva', DAY_BEFORE);
        const kapustnica = await add(peter, 'Kapustnica', '2026-12-22T09:00:00');
        const gulas = await add(admin, 'Guláš', DAY_BEFORE);
        const { mailer, deps } = mailSetup();

        await sendNewRecipesNotifications(deps, UNTIL);

        expect(received(mailer.sent)).toEqual({
            [admin.email]: ['Kapustnica'],
            [peter.email]: ['Guláš'],
            [eva.email]: ['Guláš', 'Kapustnica']
        });
        expect(mailer.sent.find((email) => email.to === eva.email)?.variables).toEqual({
            recipes: [
                { name: 'Guláš', link: `${APP_URL}/recipes/${gulas}` },
                { name: 'Kapustnica', link: `${APP_URL}/recipes/${kapustnica}` }
            ]
        });
    });

    it('leaves out Recipes added before the day began or at its end, and ones deleted since', async () => {
        const { admin, add } = await setUp();
        const eva = await createTestUser('eva', DAY_BEFORE);
        await add(admin, 'Starý', '2026-12-21T17:59:59');
        await add(admin, 'Neskorý', UNTIL);
        const deleted = await add(admin, 'Zmazaný', '2026-12-22T10:00:00');
        await recipesService.remove(admin, deleted);
        await add(admin, 'Posledný', '2026-12-22T17:59:59');
        const { mailer, deps } = mailSetup();

        await sendNewRecipesNotifications(deps, UNTIL);

        expect(received(mailer.sent)).toEqual({ [eva.email]: ['Posledný'] });
    });

    it('sends nothing to a User whose new Recipes are all their own, or when no Recipe was added', async () => {
        const { admin, add } = await setUp();
        await createTestUser('eva', DAY_BEFORE);
        const { mailer, deps } = mailSetup();

        await sendNewRecipesNotifications(deps, UNTIL);
        expect(mailer.sent).toEqual([]);

        await add(admin, 'Guláš', '2026-12-22T09:00:00');
        await db.user.updateMany({ where: { username: 'eva' }, data: { newRecipesNotification: false } });
        await sendNewRecipesNotifications(deps, UNTIL);
        expect(mailer.sent).toEqual([]);
    });

    it('emails only Active Users who have it turned on', async () => {
        const { admin, add } = await setUp();
        const eva = await createTestUser('eva', DAY_BEFORE);
        await createTestUser('pending', DAY_BEFORE, { state: UserState.PENDING });
        await createTestUser('disabled', DAY_BEFORE, { state: UserState.DISABLED });
        const off = await createTestUser('off', DAY_BEFORE);
        await db.user.update({ where: { id: off.id }, data: { newRecipesNotification: false } });
        await add(admin, 'Guláš', '2026-12-22T09:00:00');
        const { mailer, deps } = mailSetup();

        await sendNewRecipesNotifications(deps, UNTIL);

        expect(Object.keys(received(mailer.sent))).toEqual([eva.email]);
    });

    it('logs an email that cannot be sent and still emails the other Users', async () => {
        const { admin, add } = await setUp();
        const eva = await createTestUser('eva', DAY_BEFORE);
        const peter = await createTestUser('peter', DAY_BEFORE);
        await add(admin, 'Guláš', '2026-12-22T09:00:00');
        const { mailer, deps } = mailSetup();
        const send = mailer.send;
        mailer.send = async (email) => {
            if (email.to === eva.email) {
                throw new Error('SMTP down');
            }
            await send(email);
        };
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

        await sendNewRecipesNotifications(deps, UNTIL);

        expect(Object.keys(received(mailer.sent))).toEqual([peter.email]);
        expect(logged).toHaveBeenCalledWith(`Could not send the New recipes notification to User ${eva.id}`, expect.any(Error));
    });
});

describe('nextNotificationAt', () => {
    it('is today at the time while it is still ahead, otherwise tomorrow', () => {
        expect(nextNotificationAt('2026-12-22T17:59:59', '18:00')).toBe('2026-12-22T18:00:00');
        expect(nextNotificationAt('2026-12-22T18:00:00', '18:00')).toBe('2026-12-23T18:00:00');
        expect(nextNotificationAt('2026-12-22T18:00:01', '18:00')).toBe('2026-12-23T18:00:00');
        expect(nextNotificationAt('2026-12-31T23:30:00', '07:05')).toBe('2027-01-01T07:05:00');
    });
});
