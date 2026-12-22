import { expect, test, type Page } from '@playwright/test';
import { resetDatabase, seedRecipes, type SeededRecipe } from './database';
import { clearEmails } from './maildev';
import { latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

test.beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
});

/** Picks `option` in the icon-only sort menu with the test id `dropdown`. */
async function pick(page: Page, dropdown: string, option: string) {
    await page.getByTestId(dropdown).click();
    await page.getByRole('button', { name: option, exact: true }).click();
}

/** Picks `option` in the tope-ui Select with the test id `select`. */
async function choose(page: Page, select: string, option: string) {
    await page.getByTestId(select).click();
    await page.getByTestId(`${select}_options`).getByText(option, { exact: true }).click();
}

test('a Viewer searches, filters, sorts and pages Recepty, and goes back to the earlier list', async ({ page, baseURL }) => {
    // Jana, the Admin, has 16 desserts and 2 soups, the soups changed last. Eva is approved as a Viewer.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await registerUser(page, baseURL!, { email: 'eva@example.com', username: 'eva' });
    const desserts: SeededRecipe[] = Array.from({ length: 16 }, (_, i) => ({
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
        {
            name: 'Kapustnica',
            description: 'Z kyslej kapustá.',
            category: 'Polievky',
            tags: ['Údené'],
            ingredients: ['slanina'],
            updatedAt: '2026-12-03 10:00:00'
        }
    ]);
    await submitLogin(page, 'jana');
    await page.getByTestId('header_menu_item_4').click();
    await page.getByTestId('users-approve-eva').click();
    await expect(latestToast(page, 'users-notice')).toHaveText('Účet eva bol schválený.');
    await page.getByTestId('header_logout').click();

    // Eva sees the last changed first, 16 a page.
    await submitLogin(page, 'eva');
    // A card's text is its name, then its short description; only Kapustnica has one.
    const names = page.getByTestId(/^recipes-card-[0-9a-f-]+$/);
    const kapustnica = 'Kapustnica' + 'Z kyslej kapustá.';
    await expect(names).toHaveCount(16);
    await expect(names.first()).toHaveText(kapustnica);
    await expect(names.nth(1)).toHaveText('Cesnaková polievka');
    await expect(page.getByTestId('recipes-page')).toHaveText('Strana 1 z 2');
    await page.getByTestId('recipes-next').click();
    await expect(names).toHaveText(['Koláč 02', 'Koláč 01']);
    await expect(page.getByTestId('recipes-page')).toHaveText('Strana 2 z 2');
    await expect(page).toHaveURL(/page=2/);

    // The search runs while typing, in the name and short description, ignoring letter case and accents.
    // The box keeps its focus when it searches, so typing goes on after a pause.
    const searchBox = page.getByTestId('recipes-search');
    await searchBox.pressSequentially('KAP', { delay: 50 });
    await expect(page).toHaveURL(/q=KAP$/);
    await expect(searchBox).toBeFocused();
    await page.keyboard.type('USTA', { delay: 50 });
    await expect(names).toHaveText([kapustnica]);
    await expect(page).toHaveURL(/q=KAPUSTA/);
    await expect(searchBox).toBeFocused();
    await expect(page).not.toHaveURL(/page=/);
    await expect(page.getByTestId('recipes-pages')).toHaveCount(0);

    // Ingredients are not searched. Nothing matches: a Notice says so.
    await page.getByTestId('recipes-search').fill('slanina');
    await page.getByTestId('recipes-search_end_action_0').click();
    await expect(page.getByTestId('recipes-no-match')).toHaveText('Hľadaniu nezodpovedá žiadny recept.');

    // Without text, filtered by the Category Polievky, sorted by name.
    await page.getByTestId('recipes-search').fill('');
    await page.getByTestId('recipes-search').press('Enter');
    await expect(page).not.toHaveURL(/q=/);
    await expect(names).toHaveCount(16);
    // The Category and Tags are hidden until the funnel button shows them; it hides them again.
    const filtersToggle = page.getByTestId('recipes-filters-toggle');
    await expect(page.getByTestId('recipes-category')).toBeHidden();
    await filtersToggle.click();
    await expect(filtersToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('recipes-category')).toBeVisible();
    await filtersToggle.click();
    await expect(page.getByTestId('recipes-category')).toBeHidden();
    await filtersToggle.click();
    await choose(page, 'recipes-category', 'Polievky');
    await expect(names).toHaveText([kapustnica, 'Cesnaková polievka']);
    await pick(page, 'recipes-sort', 'Názov');
    // The direction button switches between newest and oldest first.
    await page.getByTestId('recipes-order').click();
    await expect(names).toHaveText(['Cesnaková polievka', kapustnica]);
    await expect(page.getByTestId('recipes-order')).toHaveAttribute('title', 'Poradie: Vzostupne');
    await page.getByTestId('recipes-order').click();
    await expect(names).toHaveText([kapustnica, 'Cesnaková polievka']);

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
    await expect(names).toHaveText([kapustnica, 'Cesnaková polievka']);
    await expect(page.getByTestId('recipes-sort')).toHaveAttribute('title', 'Zoradiť podľa: Názov');
    await expect(page.getByTestId('recipes-order')).toHaveAttribute('title', 'Poradie: Zostupne');
    await page.goForward();
    await expect(names).toHaveText(['Cesnaková polievka']);

    // The address opens the same list, for example after a reload, with its Category and Tags shown.
    await page.reload();
    await expect(page.getByTestId('recipes-filters-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(names).toHaveText(['Cesnaková polievka']);
    await expect(page.getByTestId('recipes-category')).toHaveText('Polievky');

    // A page past the last shows the last one.
    await page.goto('/?page=9');
    await expect(page.getByTestId('recipes-page')).toHaveText('Strana 2 z 2');
    await expect(names).toHaveText(['Koláč 02', 'Koláč 01']);

    // Back from a Recipe's page returns to the list as it was: its search, sort, direction and page.
    // "ol" is in every Koláč and in Cesnaková polievka: 17 Recipes, on two pages.
    await page.getByTestId('recipes-search').fill('ol');
    await page.getByTestId('recipes-search').press('Enter');
    await pick(page, 'recipes-sort', 'Názov');
    await page.getByTestId('recipes-order').click();
    await page.getByTestId('recipes-next').click();
    await expect(names).toHaveText(['Koláč 16']);
    await names.first().click();
    await expect(page.getByTestId('recipe_title')).toHaveText('Koláč 16');
    await page.getByTestId('recipe_back').click();
    await expect(names).toHaveText(['Koláč 16']);
    await expect(page.getByTestId('recipes-page')).toHaveText('Strana 2 z 2');
    await expect(page.getByTestId('recipes-search')).toHaveValue('ol');
    await expect(page.getByTestId('recipes-sort')).toHaveAttribute('title', 'Zoradiť podľa: Názov');
    await expect(page.getByTestId('recipes-order')).toHaveAttribute('title', 'Poradie: Vzostupne');
});
