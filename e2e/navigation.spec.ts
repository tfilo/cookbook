import { withMissingTable } from './database';
import { expect, test } from './test';
import { registerUser, submitLogin } from './users';

test('a User sees a loader over the old page while the page chosen in the header loads', async ({ page, baseURL }) => {
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await submitLogin(page, 'jana');
    await expect(page.getByTestId('header_menu_item_0')).toHaveAttribute('aria-current', 'page');

    // Hold the server functions behind the navigation until the loader has been checked.
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
        release = resolve;
    });
    await page.route('**/_serverFn/**', async (route) => {
        await released;
        await route.continue();
    });

    // The last item, Používatelia.
    await page.getByTestId('header_menu_item_4').click();

    await expect(page.getByTestId('page-loading')).toBeVisible();
    await expect(page.getByTestId('header_menu_item_4')).toHaveAttribute('aria-current', 'page');

    release();

    await expect(page.getByTestId('page-loading')).toHaveCount(0);
    await expect(page.getByTestId('users_action_0')).toBeVisible();
});

test('a User gets a page of the app for a wrong address and for a page that fails, and goes on from both', async ({ page, baseURL }) => {
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await submitLogin(page, 'jana');
    await expect(page.getByTestId('header_menu_item_0')).toHaveAttribute('aria-current', 'page');

    const response = await page.goto('/nic-tu-nie-je');
    expect(response?.status()).toBe(404);
    await expect(page.getByTestId('not-found')).toBeVisible();
    await expect(page.getByTestId('header_menu_item_0')).toBeVisible();
    await page.getByTestId('not-found-recipes').click();
    await expect(page).toHaveURL('/');
    await expect(page.getByTestId('not-found')).toHaveCount(0);

    // Používatelia fails in the browser, then again when the whole page is loaded from the server.
    await withMissingTable('Session', async () => {
        await page.getByTestId('header_menu_item_4').click();
        await expect(page.getByTestId('route-error')).toBeVisible();
        await page.getByTestId('route-error-retry').click();
        await page.waitForLoadState('load');
        await expect(page.getByTestId('route-error')).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('lang', 'sk');
    });
    // A page whose own loader fails has the app's error page already in the server's answer, not the router's default.
    await withMissingTable('EmailVerificationToken', async () => {
        const failed = await page.request.get('/verify-email?token=made-up');
        expect(failed.status()).toBe(500);
        const html = await failed.text();
        expect(html).toContain('data-testid="route-error"');
        expect(html).not.toContain('Something went wrong!');
    });
    await page.getByTestId('route-error-retry').click();
    await expect(page.getByTestId('users_action_0')).toBeVisible();
    await expect(page).toHaveURL('/users');
});
