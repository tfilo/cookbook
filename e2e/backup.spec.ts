import { readFile } from 'node:fs/promises';
import { solidPicture } from '../test/pictures';
import { buildZip } from '../test/zip';
import { seedRecipeChoices } from './database';
import { choose, expect, test } from './test';
import { latestToast } from './toasts';
import { registerUser, submitLogin } from './users';

test('an Admin exports the cookbook, imports the Backup and opens an imported Recipe', async ({ page, baseURL }) => {
    // The first User becomes the Admin.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await seedRecipeChoices();
    await submitLogin(page, 'jana');
    await page.getByTestId('recipes_action_0').click();
    await page.getByTestId('recipe-name').fill('Vývar');
    await choose(page, 'recipe-category', 'Polievky');
    await page.getByTestId('recipe-section-0-method').fill('Varíme dve hodiny.');
    await page
        .getByTestId('recipe-pictures-file_hidden-input')
        .setInputFiles({ name: 'vyvar.png', mimeType: 'image/png', buffer: await solidPicture(1200, 900, 'png') });
    await expect(page.getByTestId('recipe-picture-0')).toBeVisible();
    await page.getByTestId('recipe-submit').click();
    await expect(latestToast(page, 'recipe-form-notice')).toBeVisible();
    const originalPath = new URL(page.url()).pathname;

    await page.getByTestId('header_profile').click();
    const downloading = page.waitForEvent('download');
    await page.getByTestId('profile-export-download').click();
    const backup = await readFile(await (await downloading).path());

    // A file with mistakes: they are listed, and nothing is imported.
    const file = page.getByTestId('profile-import-file_hidden-input');
    await file.setInputFiles({
        name: 'chyby.zip',
        mimeType: 'application/zip',
        buffer: buildZip([{ name: 'cookbook.json', content: '{"format": "cookbook-backup", "version": 2}' }])
    });
    await page.getByTestId('profile-import-submit').click();
    await expect(page.getByTestId('profile-import-error')).toContainText('Nič sa neimportovalo');
    await expect(page.getByTestId('profile-import-problems').locator('li')).toHaveText([
        'version: Táto verzia zálohy nie je podporovaná. Podporovaná je verzia 1.',
        'categories: Toto pole chýba.',
        'tags: Toto pole chýba.',
        'unitGroups: Toto pole chýba.',
        'recipes: Toto pole chýba.'
    ]);

    await file.setInputFiles({ name: 'cookbook-backup.zip', mimeType: 'application/zip', buffer: backup });
    await page.getByTestId('profile-import-submit').click();
    await expect(page.getByTestId('profile-import-done')).toHaveText('Import je hotový. Pridané recepty: 1, pridané obrázky: 1.');
    await expect(page.getByTestId('profile-import-error')).toHaveCount(0);

    // Recepty now has the Recipe twice; the imported one is not the original.
    await page.getByTestId('header_menu_item_0').click();
    const cards = page.getByTestId(/^recipes-card-[0-9a-f-]+$/);
    await expect(cards).toHaveCount(2);
    await cards.and(page.locator(`:not([data-testid="recipes-card-${originalPath.split('/').at(-1)}"])`)).click();
    await expect(page.getByTestId('recipe_title')).toHaveText('Vývar');
    expect(new URL(page.url()).pathname).not.toBe(originalPath);
    await expect(page.getByTestId('recipe-author')).toContainText('Pridal: jana,');
    const picture = page.getByTestId('recipe-pictures').locator('img');
    await expect(picture).toHaveCount(1);
    await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
});
