import type { Page } from '@playwright/test';
import { expect, test } from './test';
import { seedRecipes } from './database';
import { closeToasts, latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

/** Replaces the browser's wake lock, which a test machine may refuse, with one that counts the locks held. */
async function fakeWakeLock(page: Page) {
    await page.addInitScript(() => {
        const state = { held: 0, refuse: false };
        Object.assign(window, { wakeLockState: state });
        Object.defineProperty(navigator, 'wakeLock', {
            value: {
                request: async () => {
                    if (state.refuse) {
                        throw new DOMException('Refused', 'NotAllowedError');
                    }
                    state.held++;
                    const lock = new EventTarget();
                    let released = false;
                    return Object.assign(lock, {
                        release: async () => {
                            if (!released) {
                                released = true;
                                state.held--;
                                lock.dispatchEvent(new Event('release'));
                            }
                        }
                    });
                }
            }
        });
    });
}

type FakeWindow = Window & { wakeLockState: { held: number; refuse: boolean } };

test('a User keeps the display on while cooking from two Recipes', async ({ page, baseURL }) => {
    await fakeWakeLock(page);
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await seedRecipes('jana', [
        { name: 'Vývar', category: 'Polievky', servings: 4, updatedAt: '2026-12-02 10:00:00' },
        { name: 'Rezeň', category: 'Mäso', servings: 2, updatedAt: '2026-12-01 10:00:00' }
    ]);
    await submitLogin(page, 'jana');
    await expect(page.getByTestId('recipes')).toBeVisible();

    const bookmark = page.getByTestId('recipe_action_1');
    const display = page.getByTestId('recipe_action_2');
    const locks = () => page.evaluate(() => (window as unknown as FakeWindow).wakeLockState.held);
    const openCard = async (name: string) => {
        await page
            .getByTestId(/^recipes-card-[0-9a-f-]+$/)
            .filter({ hasText: name })
            .click();
        await expect(page.getByTestId('recipe_title')).toHaveText(name);
    };

    // She bookmarks both Recipes, then keeps the display on in the second.
    await openCard('Vývar');
    await bookmark.click();
    await page.getByTestId('recipe_back').click();
    await openCard('Rezeň');
    await bookmark.click();
    await expect(display).toHaveAccessibleName('Nechať displej zapnutý');
    expect(await locks()).toBe(0);
    await display.click();
    await expect(display).toHaveAccessibleName('Povoliť vypnutie displeja');
    await expect.poll(locks).toBe(1);

    // Switching to the other Recipe leaves it on.
    await page.getByTestId('bookmarks').getByRole('button', { name: 'Vývar', exact: true }).click();
    await expect(page.getByTestId('recipe_title')).toHaveText('Vývar');
    await expect(display).toHaveAccessibleName('Povoliť vypnutie displeja');
    expect(await locks()).toBe(1);

    // Back on Recepty the display may turn off, and the next Recipe opens with it off.
    await page.getByTestId('recipe_back').click();
    await expect(page.getByTestId('recipes')).toBeVisible();
    await expect.poll(locks).toBe(0);
    await openCard('Vývar');
    await expect(display).toHaveAccessibleName('Nechať displej zapnutý');

    // She turns it on and off again herself.
    await display.click();
    await expect.poll(locks).toBe(1);
    await display.click();
    await expect(display).toHaveAccessibleName('Nechať displej zapnutý');
    await expect.poll(locks).toBe(0);

    // The device refuses: she is told, and the button stays off.
    await page.evaluate(() => {
        (window as unknown as FakeWindow).wakeLockState.refuse = true;
    });
    await display.click();
    await expect(latestToast(page, 'recipe-display-error')).toHaveText(
        'Zariadenie nedovolilo nechať displej zapnutý, preto sa môže vypnúť.'
    );
    await expect(display).toHaveAccessibleName('Nechať displej zapnutý');
    await closeToasts(page);
});
