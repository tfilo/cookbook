import { expect, test } from './test';
import { seedRecipes } from './database';
import { saveName } from './named-lists';
import { latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

test('an Admin adds, renames and deletes Tags on Značky, told how many Recipes have one', async ({ page, baseURL }) => {
    // The first User becomes the Admin. The emptied database holds no Tags.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await submitLogin(page, 'jana');
    await page.getByTestId('header_menu_item_1').click();
    await expect(page.getByTestId('tags-empty')).toHaveText('Zatiaľ tu nie sú žiadne značky.');

    await saveName(page, 'tags', () => page.getByTestId('tags_action_0').click(), 'Ryby');
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka Ryby bola pridaná.');
    await saveName(page, 'tags', () => page.getByTestId('tags_action_0').click(), 'Šalát');
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka Šalát bola pridaná.');
    await expect(page.getByTestId('tags-table').locator('tbody tr')).toHaveText(['Ryby', 'Šalát']);

    // Clicking a row renames its Tag, and the list is sorted again.
    await saveName(page, 'tags', () => page.getByTestId('tags-table').getByText('Šalát').click(), 'Exotika');
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka bola premenovaná na Exotika.');
    await expect(page.getByTestId('tags-table').locator('tbody tr')).toHaveText(['Exotika', 'Ryby']);

    // Deleting asks first.
    await page.getByTestId('tags-delete-Ryby').click();
    await expect(page.getByTestId('tags-delete-modal')).toContainText('Značka Ryby bude odstránená.');
    await page.getByTestId('tags-delete-modal_confirm').click();
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka Ryby bola odstránená.');
    await expect(page.getByTestId('tags-table').locator('tbody tr')).toHaveText(['Exotika']);

    // Deleting a Tag that a Recipe has says how many Recipes have it, and the Recipe stays.
    await seedRecipes('jana', [{ name: 'Hríbová polievka', category: 'Polievky', tags: ['Huby'], updatedAt: '2026-12-01 10:00:00' }]);
    await page.reload();
    await page.getByTestId('tags-delete-Huby').click();
    await expect(page.getByTestId('tags-delete-modal')).toContainText('Značku Huby má 1 recept.');
    await page.getByTestId('tags-delete-modal_confirm').click();
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka Huby bola odstránená.');
    await page.getByTestId('header_menu_item_0').click();
    await expect(page.getByTestId(/^recipes-card-[0-9a-f-]+$/)).toHaveText('Hríbová polievka');
});
