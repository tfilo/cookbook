import type { Page } from '@playwright/test';
import { expect, test } from './test';
import { seedRecipes } from './database';
import { approve, registerUser, submitLogin } from './users';

/** Enough Ingredients to make a Recipe's page scroll. */
const INGREDIENTS = Array.from({ length: 40 }, (_, index) => `surovina ${index + 1}`);

/** Opens the Recipe `name` from its card on Recepty. */
async function openCard(page: Page, name: string) {
    await page
        .getByTestId(/^recipes-card-[0-9a-f-]+$/)
        .filter({ hasText: name })
        .click();
    await expect(page.getByTestId('recipe_title')).toHaveText(name);
}

test('a Viewer bookmarks two Recipes and switches between them while cooking', async ({ page, baseURL }) => {
    // Jana, the Admin, has a soup and a main dish, and approves Eva, who stays a Viewer.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await registerUser(page, baseURL!, { email: 'eva@example.com', username: 'eva' });
    await seedRecipes('jana', [
        { name: 'Vývar', category: 'Polievky', servings: 4, ingredients: INGREDIENTS, updatedAt: '2026-12-02 10:00:00' },
        { name: 'Rezeň', category: 'Mäso', servings: 2, ingredients: INGREDIENTS, updatedAt: '2026-12-01 10:00:00' }
    ]);
    await submitLogin(page, 'jana');
    await expect(page.getByTestId('recipes')).toBeVisible();
    await page.goto('/users');
    await approve(page, 'eva');
    await page.getByTestId('header_logout').click();
    await expect(page.getByTestId('login-submit')).toBeVisible();
    await submitLogin(page, 'eva');

    const bookmarks = page.getByTestId('bookmarks');
    const circles = page.getByTestId('bookmarks-row').getByRole('button');
    const soup = bookmarks.getByRole('button', { name: 'Vývar', exact: true });
    const main = bookmarks.getByRole('button', { name: 'Rezeň', exact: true });
    const toggle = page.getByTestId('recipe_action_0');
    const portions = page.getByTestId('recipe-scale');
    const firstIngredient = page.getByTestId('recipe-section-0-ingredients').locator('li').first();
    const scrolled = () => page.evaluate(() => Math.round(window.scrollY));

    // She enters 6 portions of the soup, then bookmarks it: its circle appears, and it is the open one.
    await openCard(page, 'Vývar');
    await expect(bookmarks).toHaveCount(0);
    await portions.fill('6');
    await expect(toggle).toHaveAccessibleName('Pridať záložku');
    await toggle.click();
    await expect(toggle).toHaveAccessibleName('Odstrániť záložku');
    await expect(soup).toHaveAttribute('aria-current', 'page');
    await expect(soup).toHaveText('V');

    // She changes the portions of the bookmarked soup too: 8 are remembered from now on.
    await portions.fill('8');

    // Back on Recepty no circle is the open one. She bookmarks the main dish too, which comes second.
    await page.getByTestId('recipe_back').click();
    await expect(page.getByTestId('recipes')).toBeVisible();
    await expect(soup).not.toHaveAttribute('aria-current');
    await openCard(page, 'Rezeň');
    await toggle.click();
    await expect(circles).toHaveCount(2);
    await expect(circles.nth(0)).toHaveAccessibleName('Vývar');
    await expect(circles.nth(1)).toHaveAccessibleName('Rezeň');
    await expect(main).toHaveAttribute('aria-current', 'page');

    // The soup opens with its 8 portions, the main dish with its own 2 and scrolled to where she left it.
    await page.evaluate(() => window.scrollTo(0, 300));
    await soup.click();
    await expect(page.getByTestId('recipe_title')).toHaveText('Vývar');
    await expect(portions).toHaveValue('8');
    await expect(firstIngredient).toHaveText('200 g surovina 1');
    expect(await scrolled()).toBe(0);
    await main.click();
    await expect(page.getByTestId('recipe_title')).toHaveText('Rezeň');
    await expect(portions).toHaveValue('2');
    await expect(firstIngredient).toHaveText('100 g surovina 1');
    await expect.poll(scrolled).toBe(300);

    // A reload keeps the Bookmarks, the portions included.
    await soup.click();
    await expect(portions).toHaveValue('8');
    await page.reload();
    await expect(circles).toHaveCount(2);
    await expect(portions).toHaveValue('8');
    await expect(firstIngredient).toHaveText('200 g surovina 1');

    // However many times she switched, the browser's back button leaves the Recipes in one press.
    await page.goBack();
    await expect(page.getByTestId('recipes')).toBeVisible();

    // Removing the soup with its title button keeps the portions on its open page only; the X removes the rest.
    await soup.click();
    await expect(portions).toHaveValue('8');
    await toggle.click();
    await expect(toggle).toHaveAccessibleName('Pridať záložku');
    await expect(circles).toHaveCount(1);
    await expect(portions).toHaveValue('8');
    await main.click();
    await expect(page.getByTestId('recipe_title')).toHaveText('Rezeň');
    await bookmarks.getByRole('button', { name: 'Odstrániť všetky záložky' }).click();
    await expect(bookmarks).toHaveCount(0);
    await expect(toggle).toHaveAccessibleName('Pridať záložku');
    await page.getByTestId('recipe_back').click();
    await openCard(page, 'Vývar');
    await expect(portions).toHaveValue('4');
});
