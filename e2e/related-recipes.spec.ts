import { expect, test } from './test';
import { seedRecipes } from './database';
import { latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

test('an Admin relates Pečené zemiaky to a Recipe, scales it and sees both scaled', async ({ page, baseURL }) => {
    // Jana, the Admin, has Rezeň for 4 portions and Pečené zemiaky for 2, each with 100 g of one Ingredient.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await seedRecipes('jana', [
        { name: 'Rezeň', category: 'Mäso', servings: 4, ingredients: ['bravčové'], updatedAt: '2026-12-02 10:00:00' },
        {
            name: 'Pečené zemiaky',
            description: 'Chrumkavé.',
            category: 'Prílohy',
            servings: 2,
            ingredients: ['zemiaky'],
            updatedAt: '2026-12-01 10:00:00'
        }
    ]);
    await submitLogin(page, 'jana');

    // She opens Rezeň in the form from its card's pencil button.
    const card = page.getByTestId(/^recipes-card-[0-9a-f-]+$/).filter({ hasText: 'Rezeň' });
    await page.getByTestId(`${await card.getAttribute('data-testid')}_action`).click();
    await expect(page.getByTestId('recipe-name')).toHaveValue('Rezeň');

    // The autocomplete searches names, whatever the accents, and never offers Rezeň itself.
    const related = page.getByTestId('recipe-related');
    await related.fill('rez');
    await expect(page.getByTestId('recipe-related_option_loading')).toHaveCount(0);
    await expect(page.getByTestId('recipe-related_option_noOptions')).toBeVisible();
    await related.fill('pecene');
    await expect(page.getByTestId('recipe-related_option_loading')).toHaveCount(0);
    await page.getByTestId('recipe-related_options').getByText('Pečené zemiaky', { exact: true }).click();
    await expect(page.getByTestId('recipe-related_tag_0')).toContainText('Pečené zemiaky');
    await page.getByTestId('recipe-submit').click();
    await expect(latestToast(page, 'recipe-form-notice')).toHaveText('Recept Rezeň bol uložený.');

    // Rezeň's page shows Pečené zemiaky in full after its own Sections, with its own Pridal and Upravil but not its
    // short description, and no link to it. It is shown for Rezeň's 4 portions, not its own 2.
    await expect(page.getByTestId('recipe_title')).toHaveText('Rezeň');
    await expect(page.getByTestId('recipe-section-0-ingredients').locator('li')).toHaveText(['100 g bravčové']);
    const potatoes = page.getByTestId('recipe-related-0');
    await expect(potatoes.getByRole('heading', { level: 2 })).toHaveText('Pečené zemiaky');
    await expect(page.getByTestId('recipe-related-0-section-0-ingredients').locator('li')).toHaveText(['200 g zemiaky']);
    await expect(page.getByTestId('recipe-related-0-author')).toHaveText(/^Pridal: jana, /);
    await expect(page.getByTestId('recipe-related-0-editor')).toHaveText(/^Upravil: jana, /);
    await expect(potatoes.getByRole('link')).toHaveCount(0);
    await expect(page.getByTestId('recipe')).not.toContainText('Chrumkavé.');

    // Cooked for 6 portions: Rezeň's quantities are for 6 of its 4 portions, the potatoes' for 6 of their 2.
    const portions = page.getByTestId('recipe-scale');
    await expect(portions).toHaveValue('4');
    await portions.fill('6');
    await expect(page.getByTestId('recipe-section-0-ingredients').locator('li')).toHaveText(['150 g bravčové']);
    await expect(page.getByTestId('recipe-related-0-section-0-ingredients').locator('li')).toHaveText(['300 g zemiaky']);

    // The print button, named by its icon's label, opens the system print dialog. A saved PDF is named after the Recipe.
    await expect(page).toHaveTitle('Rezeň');
    await page.evaluate(() => {
        window.print = () => document.documentElement.setAttribute('data-printed', '');
    });
    const print = page.getByTestId('recipe_action_0');
    await expect(print).toHaveAccessibleName('Vytlačiť recept');
    await page.getByTestId('recipe_action_1').click();
    await expect(page.getByTestId('bookmarks')).toBeVisible();
    await print.click();
    await expect(page.locator('html')).toHaveAttribute('data-printed');

    // On paper there are both Recipes with their quantities for the 6 portions, which are text there.
    const printedPortions = page.getByTestId('recipe-scale-printed');
    await expect(printedPortions).toBeHidden();
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByTestId('recipe_title')).toBeVisible();
    await expect(printedPortions).toBeVisible();
    await expect(printedPortions).toHaveText('Počet porcií: 6');
    await expect(page.getByTestId('recipe-section-0-ingredients')).toBeVisible();
    await expect(page.getByTestId('recipe-related-0-section-0-ingredients')).toBeVisible();
    // The rest of the app stays off it: the header, the Bookmarks, the buttons and who added and changed the Recipes.
    for (const testId of ['header_logout', 'bookmarks', 'recipe_back', 'recipe_action_0', 'recipe_action_1', 'recipe-scale']) {
        await expect(page.getByTestId(testId)).toBeHidden();
    }
    await expect(page.getByTestId('recipe-author')).toBeHidden();
    await expect(page.getByTestId('recipe-related-0-author')).toBeHidden();
});
