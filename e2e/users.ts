import { expect, type Page } from '@playwright/test';
import type { Role } from '../src/generated/prisma/enums';
import { findLink, waitForEmail } from './maildev';
import { latestToast } from './toasts';

export const PASSWORD = 'Abcdefghij12';

/** Registers a User through the UI: email, the emailed verification link, then username and password. Returns once the User exists. */
export async function registerUser(page: Page, baseURL: string, { email, username }: { email: string; username: string }) {
    await page.goto('/register');
    await page.getByTestId('register-email').fill(email);
    await page.getByTestId('register-submit').click();
    await expect(latestToast(page, 'register-email-sent')).toContainText(email);

    const verification = await waitForEmail(email);
    await page.goto(findLink(verification, `${baseURL}/register/verify?token=`));
    await page.getByTestId('verify-username').fill(username);
    await page.getByTestId('verify-password').fill(PASSWORD);
    await page.getByTestId('verify-password-confirmation').fill(PASSWORD);
    await page.getByTestId('verify-submit').click();
    // Wait until the User exists, so a login right after does not race the registration.
    await expect(latestToast(page, 'verify-created')).toBeVisible();
}

/** On Používatelia, opens the Role of a User, chooses a Role and saves it. */
export async function chooseRole(page: Page, username: string, role: Role) {
    await page.getByTestId(`users-role-${username}`).click();
    await page.getByTestId('users-role-select').click();
    await page.getByTestId(`users-role-select_option_${role}_btn`).click();
    await page.getByTestId('users-role-modal_confirm').click();
}

/** Each Role's name, as Používatelia shows it. */
const ROLE_NAMES: Record<Role, string> = { ADMIN: 'Správca', CREATOR: 'Tvorca', VIEWER: 'Čitateľ' };

/** On Používatelia, approves a Pending User and, when `role` is given, changes their Role to it. */
export async function approve(page: Page, username: string, role?: Role) {
    await page.getByTestId(`users-approve-${username}`).click();
    await expect(latestToast(page, 'users-notice')).toHaveText(`Účet ${username} bol schválený.`);
    if (role) {
        await chooseRole(page, username, role);
        await expect(latestToast(page, 'users-notice')).toHaveText(`Používateľ ${username} má teraz rolu ${ROLE_NAMES[role]}.`);
    }
}

/** Fills in and submits the login form. */
export async function submitLogin(page: Page, identifier: string) {
    await page.goto('/login');
    await page.getByTestId('login-identifier').fill(identifier);
    await page.getByTestId('login-password').fill(PASSWORD);
    await page.getByTestId('login-submit').click();
}
