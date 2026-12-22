import { expect, test } from './test';
import { findLink, waitForEmail } from './maildev';
import { PASSWORD, registerUser, submitLogin } from './users';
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
