import { expect, test, type Page } from '@playwright/test';
import { resetDatabase } from './database';
import { clearEmails } from './maildev';
import { saveName } from './named-lists';
import { latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

test.beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
});

/** In the open Unit modal, picks the Unit group by its name. */
async function chooseUnitGroup(page: Page, name: string) {
    await page.getByTestId('units-unitGroup').click();
    await page.getByTestId('units-unitGroup_options').getByText(name, { exact: true }).click();
}

test('an Admin adds, changes and deletes Unit groups and Units on Jednotky', async ({ page, baseURL }) => {
    // The first User becomes the Admin. The emptied database holds no Unit groups, so no Unit can be added yet.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await submitLogin(page, 'jana');
    await page.getByTestId('header_menu_item_2').click();
    await expect(page.getByTestId('unitGroups-empty')).toHaveText('Zatiaľ tu nie sú žiadne kategórie jednotiek.');
    await expect(page.getByTestId('units-needs-unit-group')).toBeVisible();
    await expect(page.getByTestId('units-create')).toHaveCount(0);

    await saveName(page, 'unitGroups', () => page.getByTestId('unitGroups-create').click(), 'Objem');
    await expect(latestToast(page, 'unitGroups-notice')).toHaveText('Kategória jednotiek Objem bola pridaná.');
    await saveName(page, 'unitGroups', () => page.getByTestId('unitGroups-create').click(), 'Hmotnosť');
    await expect(page.getByTestId('unitGroups-table').locator('tbody tr')).toHaveText(['Hmotnosť', 'Objem']);

    // A Unit needs a name, an abbreviation and a Unit group; it requires a quantity unless switched off.
    await expect(page.getByTestId('units-empty')).toHaveText('Zatiaľ tu nie sú žiadne jednotky.');
    await page.getByTestId('units-create').click();
    await page.getByTestId('units-name').fill('Gram');
    await page.getByTestId('units-abbreviation').fill('g');
    await chooseUnitGroup(page, 'Hmotnosť');
    await expect(page.getByTestId('units-requiresQuantity')).toBeChecked();
    await page.getByTestId('units-modal_confirm').click();
    await expect(page.getByTestId('units-modal')).toBeHidden();
    await expect(latestToast(page, 'units-notice')).toHaveText('Jednotka Gram bola pridaná.');
    await expect(page.getByTestId('units-table').locator('tbody tr')).toHaveText([/Gram.*g.*Hmotnosť.*Áno/]);

    // Clicking a row changes its Unit, here moving it to another Unit group.
    await page.getByTestId('units-table').getByText('Gram').click();
    await expect(page.getByTestId('units-name')).toHaveValue('Gram');
    await page.getByTestId('units-name').fill('Štipka');
    await page.getByTestId('units-abbreviation').fill('št.');
    await chooseUnitGroup(page, 'Objem');
    await page.getByTestId('units-requiresQuantity_switch').click();
    await page.getByTestId('units-modal_confirm').click();
    await expect(page.getByTestId('units-modal')).toBeHidden();
    await expect(latestToast(page, 'units-notice')).toHaveText('Jednotka Štipka bola uložená.');
    await expect(page.getByTestId('units-table').locator('tbody tr')).toHaveText([/Štipka.*št\..*Objem.*Nie/]);

    // Clicking a Unit group's row renames it, and its Unit shows the new name.
    await saveName(page, 'unitGroups', () => page.getByTestId('unitGroups-table').getByText('Objem').click(), 'Ostatné');
    await expect(latestToast(page, 'unitGroups-notice')).toHaveText('Kategória jednotiek bola premenovaná na Ostatné.');
    await expect(page.getByTestId('units-table').locator('tbody tr')).toHaveText([/Štipka.*Ostatné/]);

    // Deleting asks first.
    await page.getByTestId('units-delete-Štipka').click();
    await expect(page.getByTestId('units-delete-modal')).toContainText('Jednotka Štipka bude odstránená.');
    await page.getByTestId('units-delete-modal_confirm').click();
    await expect(latestToast(page, 'units-notice')).toHaveText('Jednotka Štipka bola odstránená.');
    await expect(page.getByTestId('units-empty')).toBeVisible();

    await page.getByTestId('unitGroups-delete-Ostatné').click();
    await expect(page.getByTestId('unitGroups-delete-modal')).toContainText('Kategória jednotiek Ostatné bude odstránená.');
    await page.getByTestId('unitGroups-delete-modal_confirm').click();
    await expect(latestToast(page, 'unitGroups-notice')).toHaveText('Kategória jednotiek Ostatné bola odstránená.');
    await expect(page.getByTestId('unitGroups-table').locator('tbody tr')).toHaveText(['Hmotnosť']);
});
