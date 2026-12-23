import { readFile } from 'node:fs/promises';
import { readZip } from '../test/zip';
import { expect, test } from './test';
import { findLink, waitForEmail } from './maildev';
import { PASSWORD, approve, registerUser, submitLogin } from './users';
import { latestToast } from './toasts';

const EMAIL = 'jana@example.com';
const NEW_EMAIL = 'jana.nova@example.com';
const NEW_PASSWORD = 'Zyxwvutsrq98';

test('a User changes their username, email and password on the Profile page', async ({ page, baseURL }) => {
    await registerUser(page, baseURL!, { email: EMAIL, username: 'jana' });
    await expect(latestToast(page, 'verify-created')).toBeVisible();
    await submitLogin(page, 'jana');
    await page.getByTestId('header_profile').click();
    await expect(page.getByTestId('profile')).toBeVisible();

    await page.getByTestId('profile-username').fill('jana.nova');
    await page.getByTestId('profile-username-submit').click();
    await expect(latestToast(page, 'profile-username-done')).toContainText('jana.nova');

    await page.getByTestId('profile-email').fill(NEW_EMAIL);
    await page.getByTestId('profile-email-current-password').fill(PASSWORD);
    await page.getByTestId('profile-email-submit').click();
    await expect(latestToast(page, 'profile-email-sent')).toContainText(NEW_EMAIL);
    const verification = await waitForEmail(NEW_EMAIL);
    expect(verification.subject).toBe('Overenie novej e-mailovej adresy');
    expect((await waitForEmail(EMAIL)).subject).toBe('Žiadosť o zmenu e-mailovej adresy');
    await page.goto(findLink(verification, `${baseURL}/verify-email?token=`));
    await page.getByTestId('verify-email-submit').click();
    await expect(latestToast(page, 'verify-email-done')).toContainText(NEW_EMAIL);
    await page.getByTestId('header_profile').click();
    await expect(page.getByTestId('profile-email-current')).toContainText(NEW_EMAIL);

    await page.getByTestId('profile-current-password').fill(PASSWORD);
    await page.getByTestId('profile-password').fill(NEW_PASSWORD);
    await page.getByTestId('profile-password-confirmation').fill(NEW_PASSWORD);
    await page.getByTestId('profile-password-submit').click();
    await expect(latestToast(page, 'profile-password-done')).toBeVisible();

    await page.getByTestId('header_logout').click();
    await page.getByTestId('login-identifier').fill(NEW_EMAIL);
    await page.getByTestId('login-password').fill(NEW_PASSWORD);
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('recipes_title')).toHaveText('Recepty');
});

test('a User turns the New recipes notification off and on again on the Profile page', async ({ page, baseURL }) => {
    await registerUser(page, baseURL!, { email: EMAIL, username: 'jana' });
    await expect(latestToast(page, 'verify-created')).toBeVisible();
    await submitLogin(page, 'jana');
    await page.getByTestId('header_profile').click();
    const notification = page.getByTestId('profile-newRecipesNotification');
    await expect(notification).toBeChecked();

    await page.getByTestId('profile-newRecipesNotification_switch').click();
    await expect(latestToast(page, 'profile-notifications-done')).toHaveText('Emaily o nových receptoch už nebudete dostávať.');
    await page.reload();
    await expect(notification).not.toBeChecked();

    await page.getByTestId('profile-newRecipesNotification_switch').click();
    await expect(latestToast(page, 'profile-notifications-done')).toHaveText('Emaily o nových receptoch budete dostávať.');
    await page.reload();
    await expect(notification).toBeChecked();
});

test('an Admin downloads the Backup on the Profile page, and a Viewer is offered neither it nor the Import', async ({
    browser,
    page,
    baseURL
}) => {
    // The first User becomes the Admin.
    await registerUser(page, baseURL!, { email: EMAIL, username: 'jana' });
    await registerUser(page, baseURL!, { email: 'peter@example.com', username: 'peter' });
    await submitLogin(page, 'jana');
    await expect(page.getByTestId('recipes_title')).toBeVisible();
    await page.getByTestId('header_menu_item_4').click();
    await approve(page, 'peter');

    await page.getByTestId('header_profile').click();
    const downloading = page.waitForEvent('download');
    await page.getByTestId('profile-export-download').click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^cookbook-backup-\d{4}-\d{2}-\d{2}\.zip$/);
    const files = await readZip(await readFile(await download.path()));
    expect(JSON.parse(files.get('cookbook.json')!.content.toString('utf8'))).toMatchObject({ format: 'cookbook-backup', version: 1 });

    const peterContext = await browser.newContext();
    const peterPage = await peterContext.newPage();
    await submitLogin(peterPage, 'peter');
    await expect(peterPage.getByTestId('recipes_title')).toBeVisible();
    await peterPage.getByTestId('header_profile').click();
    await expect(peterPage.getByTestId('profile-newRecipesNotification')).toBeVisible();
    await expect(peterPage.getByTestId('profile-export-download')).toHaveCount(0);
    await expect(peterPage.getByTestId('profile-import-submit')).toHaveCount(0);
    await peterContext.close();
});
