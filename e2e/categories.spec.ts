import { expect, test, type Page } from '@playwright/test';
import { resetDatabase } from './database';
import { clearEmails } from './maildev';
import { latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

test.beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
});

/** Opens the Category modal with `open`, types the name and saves it. */
async function saveName(page: Page, open: () => Promise<void>, name: string) {
    await open();
    await page.getByTestId('categories-name').fill(name);
    await page.getByTestId('categories-modal_confirm').click();
    await expect(page.getByTestId('categories-modal')).toBeHidden();
}

test('an Admin adds, renames and deletes Categories on Kategórie', async ({ page, baseURL }) => {
    // The first User becomes the Admin. The emptied database holds no Categories.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await submitLogin(page, 'jana');
    await page.getByTestId('header_menu_item_3').click();
    await expect(page.getByTestId('categories-empty')).toHaveText('Zatiaľ tu nie sú žiadne kategórie.');

    await saveName(page, () => page.getByTestId('categories-create').click(), 'Polievky');
    await expect(latestToast(page, 'categories-notice')).toHaveText('Kategória Polievky bola pridaná.');
    await saveName(page, () => page.getByTestId('categories-create').click(), 'Čokoládové dezerty');
    await expect(latestToast(page, 'categories-notice')).toHaveText('Kategória Čokoládové dezerty bola pridaná.');
    await expect(page.getByTestId('categories-table').locator('tbody tr')).toHaveText(['Čokoládové dezerty', 'Polievky']);

    // Clicking a row renames its Category, and the list is sorted again.
    await saveName(page, () => page.getByTestId('categories-table').getByText('Polievky').click(), 'Aromatické polievky');
    await expect(latestToast(page, 'categories-notice')).toHaveText('Kategória bola premenovaná na Aromatické polievky.');
    await expect(page.getByTestId('categories-table').locator('tbody tr')).toHaveText(['Aromatické polievky', 'Čokoládové dezerty']);

    // Deleting asks first.
    await page.getByTestId('categories-delete-Čokoládové dezerty').click();
    await expect(page.getByTestId('categories-delete-modal')).toContainText('Kategória Čokoládové dezerty bude odstránená.');
    await page.getByTestId('categories-delete-modal_confirm').click();
    await expect(latestToast(page, 'categories-notice')).toHaveText('Kategória Čokoládové dezerty bola odstránená.');
    await expect(page.getByTestId('categories-table').locator('tbody tr')).toHaveText(['Aromatické polievky']);
});
