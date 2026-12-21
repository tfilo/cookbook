import { expect, test, type Page } from '@playwright/test';
import { resetDatabase } from './database';
import { clearEmails } from './maildev';
import { latestToast } from './toasts';
import { chooseRole, PASSWORD, registerUser, submitLogin } from './users';

test.beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
});

const ADMIN_MENU = ['Recepty', 'Značky', 'Jednotky', 'Kategórie', 'Používatelia'];

/** Checks that the header's menu shows exactly these items, in this order. */
async function expectMenu(page: Page, names: string[]) {
    await expect(page.getByTestId(/^header_menu_item_\d+$/)).toHaveCount(names.length);
    for (const [index, name] of names.entries()) {
        await expect(page.getByTestId(`header_menu_item_${index}`)).toHaveAccessibleName(name);
    }
}

test("an Admin changes a User's Role, and the User's menu follows", async ({ browser, page, baseURL }) => {
    // The first User becomes the Admin, and the next one waits for Approval.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await registerUser(page, baseURL!, { email: 'peter@example.com', username: 'peter' });
    await submitLogin(page, 'jana');
    await expect(page.getByTestId('recipes_title')).toBeVisible();
    await expectMenu(page, ADMIN_MENU);

    await page.getByTestId('header_menu_item_4').click();
    await page.getByTestId('users-approve-peter').click();
    await expect(latestToast(page, 'users-notice')).toHaveText('Účet peter bol schválený.');

    // Peter, approved as a Viewer, sees only Recepty, in his own browser.
    const peterContext = await browser.newContext();
    const peterPage = await peterContext.newPage();
    await peterPage.goto('/login');
    await peterPage.getByTestId('login-identifier').fill('peter');
    await peterPage.getByTestId('login-password').fill(PASSWORD);
    await peterPage.getByTestId('login-submit').click();
    await expect(peterPage.getByTestId('recipes_title')).toBeVisible();
    await expectMenu(peterPage, ['Recepty']);

    // As an Admin he sees all five items and can open Značky.
    await chooseRole(page, 'peter', 'ADMIN');
    await expect(latestToast(page, 'users-notice')).toHaveText('Používateľ peter má teraz rolu Správca.');
    await peterPage.reload();
    await expectMenu(peterPage, ADMIN_MENU);
    await peterPage.getByTestId('header_menu_item_1').click();
    await expect(peterPage.getByTestId('tags_title')).toBeVisible();

    // As a Creator he is back to Recepty only, and Značky sends him there.
    await chooseRole(page, 'peter', 'CREATOR');
    await expect(latestToast(page, 'users-notice')).toHaveText('Používateľ peter má teraz rolu Tvorca.');
    await peterPage.goto('/tags');
    await expect(peterPage.getByTestId('recipes_title')).toBeVisible();
    await expectMenu(peterPage, ['Recepty']);
    await peterContext.close();
});
