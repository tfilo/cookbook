import { expect, test, type Page } from '@playwright/test';
import { resetDatabase } from './database';
import { clearEmails } from './maildev';
import { saveName } from './named-lists';
import { latestToast } from './toasts';
import { chooseRole, registerUser, submitLogin } from './users';

test.beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
});

const METHOD = 'Hríby očistíme a nakrájame.\n\n  Varíme 20 minút.\nPodávame horúce.';

/** As the Admin, adds the Category Polievky on Kategórie and the Tags Huby and Bezmäsité on Značky. */
async function addCategoryAndTags(page: Page) {
    await page.getByTestId('header_menu_item_3').click();
    await saveName(page, 'categories', () => page.getByTestId('categories-create').click(), 'Polievky');
    await page.getByTestId('header_menu_item_1').click();
    await saveName(page, 'tags', () => page.getByTestId('tags-create').click(), 'Huby');
    await saveName(page, 'tags', () => page.getByTestId('tags-create').click(), 'Bezmäsité');
}

/** On Recepty, opens the add page and fills in the name, Category and Tags of a mushroom soup. */
async function startMushroomSoup(page: Page) {
    await page.getByTestId('header_menu_item_0').click();
    await page.getByTestId('recipes-create').click();
    await page.getByTestId('recipe-name').fill('Hríbová polievka');
    await page.getByTestId('recipe-category').click();
    await page.getByTestId('recipe-category_options').getByText('Polievky', { exact: true }).click();
    for (const tag of ['Huby', 'Bezmäsité']) {
        await page.getByTestId('recipe-tags').click();
        await page.getByTestId('recipe-tags_options').getByText(tag, { exact: true }).click();
    }
}

test('a Creator adds a Recipe and a Viewer opens it from its card', async ({ browser, page, baseURL }) => {
    // The first User becomes the Admin, who prepares a Category and Tags, and approves a Creator and a Viewer.
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await registerUser(page, baseURL!, { email: 'peter@example.com', username: 'peter' });
    await registerUser(page, baseURL!, { email: 'eva@example.com', username: 'eva' });
    await submitLogin(page, 'jana');
    await addCategoryAndTags(page);
    await page.getByTestId('header_menu_item_4').click();
    await page.getByTestId('users-approve-peter').click();
    await expect(latestToast(page, 'users-notice')).toHaveText('Účet peter bol schválený.');
    await page.getByTestId('users-approve-eva').click();
    await expect(latestToast(page, 'users-notice')).toHaveText('Účet eva bol schválený.');
    await chooseRole(page, 'peter', 'CREATOR');
    await expect(latestToast(page, 'users-notice')).toHaveText('Používateľ peter má teraz rolu Tvorca.');

    // Peter, a Creator, adds a Recipe with its short description, Servings, Method and Sources.
    const peterContext = await browser.newContext();
    const peterPage = await peterContext.newPage();
    await submitLogin(peterPage, 'peter');
    await expect(peterPage.getByTestId('recipes-empty')).toBeVisible();
    await startMushroomSoup(peterPage);
    await peterPage.getByTestId('recipe-description').fill('Z čerstvých hríbov.');
    await peterPage.getByTestId('recipe-servings').fill('4');
    await peterPage.getByTestId('recipe-method').fill(METHOD);
    await peterPage.getByTestId('recipe-add-source').click();
    await peterPage.getByTestId('recipe-source-0').fill('https://example.com/hribova-polievka');
    await peterPage.getByTestId('recipe-add-source').click();
    await peterPage.getByTestId('recipe-source-1').fill('babka Mária');
    await peterPage.getByTestId('recipe-submit').click();

    // Saving opens the Recipe.
    await expect(latestToast(peterPage, 'recipe-form-notice')).toHaveText('Recept Hríbová polievka bol pridaný.');
    await expect(peterPage.getByTestId('recipe_title')).toHaveText('Hríbová polievka');
    await expect(peterPage.getByTestId('recipe-author')).toContainText('Pridal: peter,');
    await peterContext.close();

    // Eva, a Viewer, cannot add Recipes, but sees the card and opens the Recipe.
    const evaContext = await browser.newContext();
    const evaPage = await evaContext.newPage();
    await submitLogin(evaPage, 'eva');
    await expect(evaPage.getByTestId('recipes_title')).toBeVisible();
    await expect(evaPage.getByTestId('recipes-create')).toHaveCount(0);
    const card = evaPage.getByTestId(/^recipes-card-[0-9a-f-]+-cell$/);
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('Hríbová polievka');
    await expect(card).toContainText('Z čerstvých hríbov.');
    await expect(card.getByTestId(/-category$/)).toHaveText('Polievky');
    await expect(card.getByTestId(/-tag-\d+$/)).toHaveText(['Bezmäsité', 'Huby']);
    await card.getByRole('button', { name: /Hríbová polievka/ }).click();

    // The page shows the name, the Method as typed, the Sources and, last, Pridal and Upravil; not the short description.
    await expect(evaPage.getByTestId('recipe_title')).toHaveText('Hríbová polievka');
    expect(await evaPage.getByTestId('recipe-method').innerText()).toBe(METHOD);
    const link = evaPage.getByTestId('recipe-source-0');
    await expect(link).toHaveAttribute('href', 'https://example.com/hribova-polievka');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(evaPage.getByTestId('recipe-source-1')).toHaveText('babka Mária');
    await expect(evaPage.getByTestId('recipe-source-1')).not.toHaveAttribute('href');
    await expect(evaPage.getByTestId('recipe-author')).toHaveText(/^Pridal: peter, \d{1,2}\. \d{1,2}\. \d{4} \d{2}:\d{2}$/);
    await expect(evaPage.getByTestId('recipe-editor')).toHaveText(/^Upravil: peter, \d{1,2}\. \d{1,2}\. \d{4} \d{2}:\d{2}$/);
    await expect(evaPage.getByTestId('recipe')).not.toContainText('Z čerstvých hríbov.');
    await evaContext.close();
});

test('an Admin deletes a Tag that a Recipe has, after being told how many Recipes have it', async ({ page, baseURL }) => {
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await submitLogin(page, 'jana');
    await addCategoryAndTags(page);
    await startMushroomSoup(page);
    await page.getByTestId('recipe-submit').click();
    await expect(page.getByTestId('recipe_title')).toHaveText('Hríbová polievka');

    // A Category that a Recipe is in cannot be deleted.
    await page.getByTestId('header_menu_item_3').click();
    await page.getByTestId('categories-delete-Polievky').click();
    await page.getByTestId('categories-delete-modal_confirm').click();
    await expect(latestToast(page, 'categories-error')).toHaveText('Kategóriu nie je možné odstrániť, kým ju používajú recepty.');

    // Deleting a Tag says how many Recipes have it, and removes it from them.
    await page.getByTestId('header_menu_item_1').click();
    await page.getByTestId('tags-delete-Huby').click();
    await expect(page.getByTestId('tags-delete-modal')).toContainText('Značku Huby má 1 recept.');
    await page.getByTestId('tags-delete-modal_confirm').click();
    await expect(latestToast(page, 'tags-notice')).toHaveText('Značka Huby bola odstránená.');
    await page.getByTestId('header_menu_item_0').click();
    await expect(page.getByTestId(/-tag-\d+$/)).toHaveText(['Bezmäsité']);
});
