import { expect, test, type Page } from '@playwright/test';
import { resetDatabase, seedRecipes, type SeededRecipe } from './database';
import { clearEmails } from './maildev';
import { latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

test.beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
});

/** Picks `option` in the tope-ui Select with the test id `select`. */
async function choose(page: Page, select: string, option: string) {
    await page.getByTestId(select).click();
    await page.getByTestId(`${select}_options`).getByText(option, { exact: true }).click();
}

test('a Viewer searches, filters, sorts and pages Recepty, and goes back to the earlier list', async ({ page, baseURL }) => {
    // Jana, the Admin, has 24 desserts and 2 soups, the soups changed last. Eva is approved as a Viewer.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await registerUser(page, baseURL!, { email: 'eva@example.com', username: 'eva' });
    const desserts: SeededRecipe[] = Array.from({ length: 24 }, (_, i) => ({
        name: `Koláč ${String(i + 1).padStart(2, '0')}`,
        category: 'Dezerty',
        updatedAt: `2026-12-01 10:${String(i).padStart(2, '0')}:00`
    }));
    await seedRecipes('jana', [
        ...desserts,
        {
            name: 'Cesnaková polievka',
            category: 'Polievky',
            tags: ['Bezmäsité'],
            ingredients: ['cesnak'],
            updatedAt: '2026-12-02 10:00:00'
        },
        { name: 'Kapustnica', category: 'Polievky', tags: ['Údené'], ingredients: ['kyslá kapustá'], updatedAt: '2026-12-03 10:00:00' }
    ]);
    await submitLogin(page, 'jana');
    await page.getByTestId('header_menu_item_4').click();
    await page.getByTestId('users-approve-eva').click();
    await expect(latestToast(page, 'users-notice')).toHaveText('Účet eva bol schválený.');
    await page.getByTestId('header_logout').click();

    // Eva sees the last changed first, 24 a page.
    await submitLogin(page, 'eva');
    // The seeded Recipes have no short description, so a card's text is its name.
    const names = page.getByTestId(/^recipes-card-[0-9a-f-]+$/);
    await expect(names).toHaveCount(24);
    await expect(names.first()).toHaveText('Kapustnica');
    await expect(names.nth(1)).toHaveText('Cesnaková polievka');
    await expect(page.getByTestId('recipes-page')).toHaveText('Strana 1 z 2');
    await page.getByTestId('recipes-next').click();
    await expect(names).toHaveText(['Koláč 02', 'Koláč 01']);
    await expect(page.getByTestId('recipes-page')).toHaveText('Strana 2 z 2');
    await expect(page).toHaveURL(/page=2/);

    // The search ignores letter case and accents, and finds an Ingredient.
    await page.getByTestId('recipes-search').fill('KAPUSTA');
    await page.getByTestId('recipes-search').press('Enter');
    await expect(names).toHaveText(['Kapustnica']);
    await expect(page).not.toHaveURL(/page=/);
    await expect(page.getByTestId('recipes-pages')).toHaveCount(0);

    // Nothing matches: a Notice says so.
    await page.getByTestId('recipes-search').fill('bryndza');
    await page.getByTestId('recipes-search_end_action_0').click();
    await expect(page.getByTestId('recipes-no-match')).toHaveText('Hľadaniu nezodpovedá žiadny recept.');

    // Without text, filtered by the Category Polievky, sorted by name.
    await page.getByTestId('recipes-search').fill('');
    await page.getByTestId('recipes-search').press('Enter');
    await expect(names).toHaveCount(24);
    await choose(page, 'recipes-category', 'Polievky');
    await expect(names).toHaveText(['Kapustnica', 'Cesnaková polievka']);
    await choose(page, 'recipes-sort', 'Názov');
    await choose(page, 'recipes-order', 'Vzostupne');
    await expect(names).toHaveText(['Cesnaková polievka', 'Kapustnica']);
    await choose(page, 'recipes-order', 'Zostupne');
    await expect(names).toHaveText(['Kapustnica', 'Cesnaková polievka']);

    // Only the Recipes with every chosen Tag.
    await choose(page, 'recipes-tags', 'Bezmäsité');
    await expect(names).toHaveText(['Cesnaková polievka']);
    await choose(page, 'recipes-tags', 'Údené');
    await expect(page.getByTestId('recipes-no-match')).toBeVisible();

    // Back restores each earlier list with its choices; forward returns.
    await page.goBack();
    await expect(names).toHaveText(['Cesnaková polievka']);
    await expect(page.getByTestId('recipes-tags_tag_0')).toContainText('Bezmäsité');
    await expect(page.getByTestId('recipes-tags_tag_1')).toHaveCount(0);
    await page.goBack();
    await expect(names).toHaveText(['Kapustnica', 'Cesnaková polievka']);
    await expect(page.getByTestId('recipes-sort')).toHaveText('Názov');
    await expect(page.getByTestId('recipes-order')).toHaveText('Zostupne');
    await page.goForward();
    await expect(names).toHaveText(['Cesnaková polievka']);

    // The address opens the same list, for example after a reload.
    await page.reload();
    await expect(names).toHaveText(['Cesnaková polievka']);
    await expect(page.getByTestId('recipes-category')).toHaveText('Polievky');

    // A page past the last shows the last one.
    await page.goto('/?page=9');
    await expect(page.getByTestId('recipes-page')).toHaveText('Strana 2 z 2');
    await expect(names).toHaveText(['Koláč 02', 'Koláč 01']);
});
