import { expect, test } from '@playwright/test';
import { resetDatabase, seedRecipes } from './database';
import { clearEmails } from './maildev';
import { latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

test.beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
});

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
});
