import { expect, test, type Page } from '@playwright/test';
import { resetDatabase } from './database';
import { clearEmails } from './maildev';
import { latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

test.beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
});

/** Opens the Tag modal with `open`, types the name and saves it. */
async function saveName(page: Page, open: () => Promise<void>, name: string) {
    await open();
    await page.getByTestId('tags-name').fill(name);
    await page.getByTestId('tags-modal_confirm').click();
    await expect(page.getByTestId('tags-modal')).toBeHidden();
}

test('an Admin adds, renames and deletes Tags on Značky', async ({ page, baseURL }) => {
    // The first User becomes the Admin. The emptied database holds no Tags.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await submitLogin(page, 'jana');
    await page.getByTestId('header_menu_item_1').click();
    await expect(page.getByTestId('tags-empty')).toHaveText('Zatiaľ tu nie sú žiadne značky.');

    await saveName(page, () => page.getByTestId('tags-create').click(), 'Ryby');
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka Ryby bola pridaná.');
    await saveName(page, () => page.getByTestId('tags-create').click(), 'Šalát');
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka Šalát bola pridaná.');
    await expect(page.getByTestId('tags-table').locator('tbody tr')).toHaveText(['Ryby', 'Šalát']);

    // Clicking a row renames its Tag, and the list is sorted again.
    await saveName(page, () => page.getByTestId('tags-table').getByText('Šalát').click(), 'Exotika');
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka bola premenovaná na Exotika.');
    await expect(page.getByTestId('tags-table').locator('tbody tr')).toHaveText(['Exotika', 'Ryby']);

    // Deleting asks first.
    await page.getByTestId('tags-delete-Ryby').click();
    await expect(page.getByTestId('tags-delete-modal')).toContainText('Značka Ryby bude odstránená.');
    await page.getByTestId('tags-delete-modal_confirm').click();
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka Ryby bola odstránená.');
    await expect(page.getByTestId('tags-table').locator('tbody tr')).toHaveText(['Exotika']);
});
