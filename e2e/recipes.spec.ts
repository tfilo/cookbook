import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { choose, expect, test } from './test';
import { solidPicture } from '../test/pictures';
import { seedRecipeChoices } from './database';
import { closeToasts, latestToast } from './toasts';
import { approve, registerUser, submitLogin } from './users';

const METHOD = 'Hríby očistíme a nakrájame.\n\n  Varíme 20 minút.\nPodávame horúce.';

/** In Section `section` of the Recipe form, adds an Ingredient with its name, the Unit labelled `unit` and a quantity. */
async function addIngredient(page: Page, section: number, name: string, unit: string, quantity: string) {
    const line = await page.getByTestId(new RegExp(`^recipe-section-${section}-ingredient-\\d+-name$`)).count();
    const prefix = `recipe-section-${section}-ingredient-${line}`;
    await page.getByTestId(`recipe-section-${section}-add-ingredient`).click();
    await page.getByTestId(`${prefix}-name`).fill(name);
    await choose(page, `${prefix}-unit`, unit);
    await page.getByTestId(`${prefix}-quantity`).fill(quantity);
}

/** Swipes a finger across the middle of the screen, `direction` being where it moves, as a phone's touch screen sends it. */
async function swipe(page: Page, direction: 'left' | 'right') {
    const cdp = await page.context().newCDPSession(page);
    const { width, height } = page.viewportSize()!;
    const y = height / 2;
    const [from, to] = direction === 'left' ? [width * 0.7, width * 0.3] : [width * 0.3, width * 0.7];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
    for (let step = 1; step <= 5; step++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + ((to - from) * step) / 5, y }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
}

/**
 * Drags the handle with the test id `from` with the mouse onto the handle `to`, and drops it there. Both must fit on the
 * screen together: the mouse only reaches what is in view.
 */
async function dragHandle(page: Page, from: string, to: string) {
    // Centred, not just in view: a handle at the very edge of the screen does not start a drag.
    await page.getByTestId(from).evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const centre = async (testId: string) => {
        const box = await page.getByTestId(testId).boundingBox();
        return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
    };
    const start = await centre(from);
    const end = await centre(to);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 10 });
    await page.mouse.up();
}

/** Waits until the Picture at `index` of the Recipe form is shown `width` × `height` pixels large, in its small size. */
async function expectPictureSize(page: Page, index: number, width: number, height: number) {
    const image = page.getByTestId(`recipe-picture-${index}`).locator('img');
    await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => (img.complete ? [img.naturalWidth, img.naturalHeight] : null)))
        .toEqual([width, height]);
}

/** Drags an Ingredient's handle with the mouse onto the handle of another Ingredient, and drops it there. */
async function dragIngredient(page: Page, section: number, from: number, to: number) {
    const handle = (ingredient: number) => `recipe-section-${section}-ingredient-${ingredient}-handle`;
    await dragHandle(page, handle(from), handle(to));
}

/** A photo of one colour as the browser picks it from disk. */
async function photo(name: string, format: 'jpeg' | 'png', red: number) {
    const buffer = await solidPicture(1200, 900, format, red);
    return { name, mimeType: `image/${format}`, buffer };
}

/** The ids of the Pictures in the Recipe form, in the order shown. */
async function formPictures(page: Page): Promise<(string | null)[]> {
    const pictures = page.getByTestId(/^recipe-picture-\d+$/);
    return Promise.all((await pictures.all()).map((picture) => picture.getAttribute('data-picture-id')));
}

/** From Recepty, opens the add page and fills in the name `name` and the Category Polievky. */
async function startSoup(page: Page, name: string) {
    await page.getByTestId('header_menu_item_0').click();
    await page.getByTestId('recipes_action_0').click();
    await page.getByTestId('recipe-name').fill(name);
    await choose(page, 'recipe-category', 'Polievky');
}

/** From Recepty, opens the add page and fills in the name, Category and Tags of a mushroom soup. */
async function startMushroomSoup(page: Page) {
    await startSoup(page, 'Hríbová polievka');
    for (const tag of ['Huby', 'Bezmäsité']) {
        await choose(page, 'recipe-tags', tag);
    }
}

test('a Creator adds a Recipe and a Viewer opens it from its card', async ({ browser, page, baseURL }) => {
    // The first User becomes the Admin, who approves a Creator and a Viewer. The Category, Tags and Units are there.
    await seedRecipeChoices();
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await registerUser(page, baseURL!, { email: 'peter@example.com', username: 'peter' });
    await registerUser(page, baseURL!, { email: 'eva@example.com', username: 'eva' });
    await submitLogin(page, 'jana');
    await page.getByTestId('header_menu_item_4').click();
    await approve(page, 'peter', 'CREATOR');
    await approve(page, 'eva');

    // Peter, a Creator, adds a Recipe with its short description, Servings, Sections and Sources.
    const peterContext = await browser.newContext();
    const peterPage = await peterContext.newPage();
    await submitLogin(peterPage, 'peter');
    await expect(peterPage.getByTestId('recipes-empty')).toBeVisible();
    await startMushroomSoup(peterPage);
    await peterPage.getByTestId('recipe-description').fill('Z čerstvých hríbov.');
    await peterPage.getByTestId('recipe-servings').fill('4');

    // The form starts with one Section, left without a name.
    await addIngredient(peterPage, 0, 'hríby', 'Gram (g)', '250');
    await addIngredient(peterPage, 0, 'soľ', 'Štipka (št.)', '');
    // Soľ is dragged by its handle above hríby.
    await dragIngredient(peterPage, 0, 1, 0);
    await expect(peterPage.getByTestId('recipe-section-0-ingredient-0-name')).toHaveValue('soľ');
    await expect(peterPage.getByTestId('recipe-section-0-ingredient-1-name')).toHaveValue('hríby');

    // A second Section, moved above the first with its button.
    await peterPage.getByTestId('recipe-add-section').click();
    await peterPage.getByTestId('recipe-section-1-name').fill('Zápražka');
    await addIngredient(peterPage, 1, 'múka', 'Gram (g)', '1.5');
    await addIngredient(peterPage, 1, 'maslo', 'Gram (g)', '20');
    // Maslo is moved above múka with the up arrow on its handle, which says where it is now and keeps focus.
    await peterPage.getByTestId('recipe-section-1-ingredient-1-handle').focus();
    await peterPage.keyboard.press('ArrowUp');
    await expect(peterPage.getByTestId('recipe-section-1-ingredient-0-name')).toHaveValue('maslo');
    await expect(peterPage.getByTestId('recipe-section-1-ingredient-1-name')).toHaveValue('múka');
    await expect(peterPage.getByTestId('recipe-section-1-ingredient-moved')).toHaveText('Surovina je teraz na mieste 1 z 2.');
    await expect(peterPage.getByTestId('recipe-section-1-ingredient-0-handle')).toBeFocused();
    await peterPage.getByTestId('recipe-section-1-method').fill('Múku opražíme na masle.');
    await peterPage.getByRole('button', { name: 'Posunúť sekciu 2 vyššie' }).click();
    await expect(peterPage.getByTestId('recipe-section-0-name')).toHaveValue('Zápražka');
    await expect(peterPage.getByTestId('recipe-section-0-ingredient-1-quantity')).toHaveValue('1.5');
    await expect(peterPage.getByTestId('recipe-section-1-name')).toHaveValue('');
    await expect(peterPage.getByTestId('recipe-section-1-ingredient-0-name')).toHaveValue('soľ');
    // A third Section, also without a name, with only a Method.
    await peterPage.getByTestId('recipe-add-section').click();
    await peterPage.getByTestId('recipe-section-2-method').fill(METHOD);

    // Three Pictures picked at once, a JPEG, a PNG and an iPhone's HEIC photo, are uploaded and shown in the order picked;
    // the first is the cover.
    await peterPage.getByTestId('recipe-pictures-file_hidden-input').setInputFiles([
        await photo('polievka.jpg', 'jpeg', 200),
        await photo('hriby.png', 'png', 120),
        {
            name: 'IMG_0001.HEIC',
            mimeType: 'image/heic',
            buffer: await readFile(join(import.meta.dirname, '../test/fixtures/photo.heic'))
        }
    ]);
    await expect(peterPage.getByTestId(/^recipe-picture-\d+$/)).toHaveCount(3);
    await expect(peterPage.getByTestId('recipe-pictures-uploading')).toHaveCount(0);
    const [soup, mushrooms, heic] = await formPictures(peterPage);
    await expect(peterPage.getByTestId('recipe-picture-0')).toContainText('Obal');
    // The HEIC photo is dragged by its handle to the front, becoming the cover.
    await dragHandle(peterPage, 'recipe-picture-2-handle', 'recipe-picture-0-handle');
    await expect.poll(() => formPictures(peterPage)).toEqual([heic, soup, mushrooms]);
    await expect(peterPage.getByTestId('recipe-picture-0')).toContainText('Obal');
    // The soup is moved behind the mushrooms with the down arrow on its handle, which says where it is now.
    await peterPage.getByTestId('recipe-picture-1-handle').focus();
    await peterPage.keyboard.press('ArrowDown');
    await expect.poll(() => formPictures(peterPage)).toEqual([heic, mushrooms, soup]);
    await expect(peterPage.getByTestId('recipe-picture-moved')).toHaveText('Obrázok je teraz na mieste 3 z 3.');
    // The mushrooms are removed.
    await peterPage.getByTestId('recipe-picture-1-remove').click();
    await expect.poll(() => formPictures(peterPage)).toEqual([heic, soup]);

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
    await expect(evaPage.getByTestId('recipes_action_0')).toHaveCount(0);
    const card = evaPage.getByTestId(/^recipes-card-[0-9a-f-]+$/);
    await expect(card).toHaveCount(1);
    await expect(card).toHaveText('Hríbová polievka' + 'Z čerstvých hríbov.');
    // Its cover is the first Picture, small.
    await expect(card.locator(`[style*="/pictures/${heic}/small"]`)).toHaveCount(1);
    // A Viewer changes no Recipe, so the card has no pencil button.
    await expect(evaPage.getByTestId(/^recipes-card-[0-9a-f-]+_action$/)).toHaveCount(0);
    await card.click();

    // The page shows the name, the Sections in their order with their Ingredients and Methods as typed, the Sources and,
    // last, Pridal and Upravil; not the short description. A Section without a name has no
    // title, and within a Section, Suroviny and Postup head only what it has.
    await expect(evaPage.getByTestId('recipe_title')).toHaveText('Hríbová polievka');
    await expect(evaPage.getByRole('heading', { level: 2 })).toHaveText(['Zápražka', 'Obrázky', 'Zdroje']);
    await expect(evaPage.getByRole('heading', { level: 3 })).toHaveText(['Suroviny', 'Postup', 'Suroviny', 'Postup']);
    await expect(evaPage.getByTestId('recipe-section-0-ingredients').locator('li')).toHaveText(['20 g maslo', '1,5 g múka']);
    await expect(evaPage.getByTestId('recipe-section-0-method')).toHaveText('Múku opražíme na masle.');
    await expect(evaPage.getByTestId('recipe-section-1-ingredients').locator('li')).toHaveText(['št. soľ', '250 g hríby']);
    await expect(evaPage.getByTestId('recipe-section-1-method')).toHaveCount(0);
    await expect(evaPage.getByTestId('recipe-section-2-ingredients')).toHaveCount(0);
    expect(await evaPage.getByTestId('recipe-section-2-method').innerText()).toBe(METHOD);
    // The Recipe makes 4 portions. Eva cooks 6: every quantity is recalculated, with a decimal comma; soľ has none and stays.
    const portions = evaPage.getByTestId('recipe-scale');
    await expect(evaPage.getByTestId('recipe-scale_label')).toHaveText('Počet porcií');
    await expect(portions).toHaveValue('4');
    // The up arrow adds one portion at a time.
    await portions.press('ArrowUp');
    await portions.press('ArrowUp');
    await expect(portions).toHaveValue('6');
    await expect(evaPage.getByTestId('recipe-section-0-ingredients').locator('li')).toHaveText(['30 g maslo', '2,25 g múka']);
    await expect(evaPage.getByTestId('recipe-section-1-ingredients').locator('li')).toHaveText(['št. soľ', '375 g hríby']);
    // The small Pictures, after the Methods and before the Sources, in their order.
    const pictures = evaPage.getByTestId('recipe-pictures').locator('button');
    await expect(pictures).toHaveCount(2);
    await expect(pictures.locator('img').nth(0)).toHaveAttribute('src', `/pictures/${heic}/small`);
    await expect(pictures.locator('img').nth(1)).toHaveAttribute('src', `/pictures/${soup}/small`);
    for (const image of await pictures.locator('img').all()) {
        await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
    }

    // Clicking a Picture opens it full screen, large, loading only its large file and the next one's.
    const largeLoaded: string[] = [];
    evaPage.on('request', (request) => {
        const match = /\/pictures\/([0-9a-f-]+)\/large$/.exec(request.url());
        if (match) {
            largeLoaded.push(match[1]);
        }
    });
    const lightbox = evaPage.getByTestId('picture-lightbox');
    const lightboxImage = evaPage.getByTestId('picture-lightbox-image');
    const previous = evaPage.getByTestId('picture-lightbox-previous');
    const next = evaPage.getByTestId('picture-lightbox-next');
    await evaPage.getByTestId('recipe-picture-1').click();
    await expect(lightbox).toBeVisible();
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${soup}/large`);
    await expect(lightboxImage).toHaveAccessibleName('Obrázok 2 receptu Hríbová polievka');
    // Its small file is behind it, seen while the large one loads.
    await expect(evaPage.getByTestId('picture-lightbox-placeholder')).toHaveAttribute('src', `/pictures/${soup}/small`);
    // Focus is in the lightbox. The next one ahead of the last is the first.
    await expect(previous).toBeFocused();
    await expect.poll(() => largeLoaded).toEqual([soup, heic]);
    // Escape closes it, and focus goes back to the Picture clicked.
    await evaPage.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
    await expect(evaPage.getByTestId('recipe-picture-1')).toBeFocused();

    // The buttons, the arrow keys (also after a click on the Picture) and swiping move between the Pictures, going
    // round from the last to the first and back.
    await evaPage.getByTestId('recipe-picture-0').click();
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${heic}/large`);
    await next.click();
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${soup}/large`);
    await next.click();
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${heic}/large`);
    await previous.click();
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${soup}/large`);
    await lightboxImage.click();
    await evaPage.keyboard.press('ArrowRight');
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${heic}/large`);
    await evaPage.keyboard.press('ArrowLeft');
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${soup}/large`);
    await swipe(evaPage, 'left');
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${heic}/large`);
    await swipe(evaPage, 'right');
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${soup}/large`);
    // Both large files were loaded once; moving between them loaded nothing more.
    expect(largeLoaded).toEqual([soup, heic]);
    await evaPage.getByTestId('picture-lightbox-close').click();
    await expect(lightbox).toBeHidden();
    await expect(evaPage.getByTestId('recipe-picture-0')).toBeFocused();

    // On a slow connection the small file is seen until the large one has loaded in full. Reloaded, so none is loaded yet.
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
        release = resolve;
    });
    await evaPage.route('**/pictures/*/large', async (route) => {
        await released;
        await route.continue();
    });
    await evaPage.reload();
    await evaPage.getByTestId('recipe-picture-0').click();
    await expect(evaPage.getByTestId('picture-lightbox-placeholder')).toBeVisible();
    await expect(lightboxImage).toHaveCSS('opacity', '0');
    release();
    await expect(lightboxImage).toHaveCSS('opacity', '1');
    await next.click();
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${soup}/large`);
    await expect(lightboxImage).toHaveCSS('opacity', '1');
    await previous.click();
    await expect(lightboxImage).toHaveAttribute('src', `/pictures/${heic}/large`);
    await expect(lightboxImage).toHaveCSS('opacity', '1');
    await evaPage.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
    // Only logged-in Users get the files.
    const large = await evaPage.request.get(`/pictures/${heic}/large`);
    expect(large.status()).toBe(200);
    expect(large.headers()['content-type']).toBe('image/webp');
    expect(large.headers()['x-content-type-options']).toBe('nosniff');
    const loggedOut = await browser.newContext();
    expect((await loggedOut.request.get(`${baseURL}/pictures/${heic}/large`)).status()).toBe(401);
    await loggedOut.close();
    const link = evaPage.getByTestId('recipe-source-0');
    await expect(link).toHaveAttribute('href', 'https://example.com/hribova-polievka');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // It opens the other website in a new tab, answered here instead of over the internet.
    await evaContext.route('https://example.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Recept' }));
    const opened = evaContext.waitForEvent('page');
    await link.click();
    const website = await opened;
    await expect(website).toHaveURL('https://example.com/hribova-polievka');
    await expect(website.locator('body')).toHaveText('Recept');
    await website.close();
    await expect(evaPage.getByTestId('recipe-source-1')).toHaveText('babka Mária');
    await expect(evaPage.getByTestId('recipe-source-1')).not.toHaveAttribute('href');
    await expect(evaPage.getByTestId('recipe-author')).toHaveText(/^Pridal: peter, \d{1,2}\. \d{1,2}\. \d{4} \d{2}:\d{2}$/);
    await expect(evaPage.getByTestId('recipe-editor')).toHaveText(/^Upravil: peter, \d{1,2}\. \d{1,2}\. \d{4} \d{2}:\d{2}$/);
    await expect(evaPage.getByTestId('recipe')).not.toContainText('Z čerstvých hríbov.');
    await evaContext.close();
});

/**
 * From Recepty, adds a Recipe with only a name, the Category Polievky and one Section with 250 g of `ingredient`, and
 * opens it. With no `ingredient`, the Section the form starts with is removed, and the Recipe has no Sections.
 */
async function addSoup(page: Page, name: string, ingredient: string | null) {
    await startSoup(page, name);
    if (ingredient === null) {
        await page.getByRole('button', { name: 'Odstrániť sekciu 1' }).click();
    } else {
        await page.getByTestId('recipe-section-0-name').fill('Polievka');
        await addIngredient(page, 0, ingredient, 'Gram (g)', '250');
    }
    await page.getByTestId('recipe-submit').click();
    await expect(page.getByTestId('recipe_title')).toHaveText(name);
    // The toast saying it was added covers the buttons to change and delete it.
    await closeToasts(page);
}

test('a Creator changes and deletes their own Recipe, and sees no buttons on someone else’s', async ({ browser, page, baseURL }) => {
    // The Admin approves Peter and Fero as Creators. The Category and Units are there.
    await seedRecipeChoices();
    await registerUser(page, baseURL!, { email: 'jana@example.com', username: 'jana' });
    await registerUser(page, baseURL!, { email: 'peter@example.com', username: 'peter' });
    await registerUser(page, baseURL!, { email: 'fero@example.com', username: 'fero' });
    await submitLogin(page, 'jana');
    await page.getByTestId('header_menu_item_4').click();
    for (const username of ['peter', 'fero']) {
        await approve(page, username, 'CREATOR');
    }

    // Fero adds a Recipe, with no Sections: Peter sees it, but no button to change or delete it.
    const feroContext = await browser.newContext();
    const feroPage = await feroContext.newPage();
    await submitLogin(feroPage, 'fero');
    await addSoup(feroPage, 'Kapustnica', null);
    await feroContext.close();

    const peterContext = await browser.newContext();
    const peterPage = await peterContext.newPage();
    await submitLogin(peterPage, 'peter');
    await expect(peterPage.getByTestId(/^recipes-card-[0-9a-f-]+$/)).toHaveText('Kapustnica');
    await expect(peterPage.getByTestId(/^recipes-card-[0-9a-f-]+_action$/)).toHaveCount(0);
    await peterPage.getByTestId(/^recipes-card-[0-9a-f-]+$/).click();
    await expect(peterPage.getByTestId('recipe_title')).toHaveText('Kapustnica');
    await expect(peterPage.getByTestId('recipe-author')).toContainText('Pridal: fero,');
    await expect(peterPage.getByTestId('recipe-edit')).toHaveCount(0);
    await expect(peterPage.getByTestId('recipe-delete')).toHaveCount(0);

    // Peter adds his own Recipe; its page has no buttons to change or delete it either. On Recepty only its card has
    // the pencil button, which opens the form that changes it, filled with it.
    await addSoup(peterPage, 'Hríbová polievka', 'hríby');
    await expect(peterPage.getByTestId('recipe-edit')).toHaveCount(0);
    await expect(peterPage.getByTestId('recipe-delete')).toHaveCount(0);
    await peterPage.getByTestId('recipe_back').click();
    const ownCard = peterPage.getByTestId(/^recipes-card-[0-9a-f-]+$/).filter({ hasText: 'Hríbová polievka' });
    const editButtons = peterPage.getByTestId(/^recipes-card-[0-9a-f-]+_action$/);
    await expect(editButtons).toHaveCount(1);
    await expect(editButtons).toHaveAttribute('data-testid', `${await ownCard.getAttribute('data-testid')}_action`);
    await editButtons.click();
    await expect(peterPage.getByTestId('recipe-form_title')).toHaveText('Upraviť recept');
    // Zrušiť returns to Recepty, without saving.
    await peterPage.getByTestId('recipe-name').fill('Niečo iné');
    await peterPage.getByTestId('recipe-cancel').click();
    await expect(peterPage.getByTestId('recipes_title')).toBeVisible();
    await editButtons.click();
    await expect(peterPage.getByTestId('recipe-name')).toHaveValue('Hríbová polievka');
    await expect(peterPage.getByTestId('recipe-section-0-ingredient-0-name')).toHaveValue('hríby');
    await expect(peterPage.getByTestId('recipe-section-0-ingredient-0-quantity')).toHaveValue('250');
    await peterPage.getByTestId('recipe-name').fill('Hubová polievka');
    await peterPage.getByTestId('recipe-section-0-ingredient-0-quantity').fill('300');
    // A Picture just uploaded is turned to the right; turning it back to the left shows the uploaded one again.
    await peterPage.getByTestId('recipe-pictures-file_hidden-input').setInputFiles([await photo('hriby.jpg', 'jpeg', 200)]);
    await expectPictureSize(peterPage, 0, 640, 480);
    const [uploaded] = await formPictures(peterPage);
    await peterPage.getByTestId('recipe-picture-0-rotate-right').click();
    await expectPictureSize(peterPage, 0, 480, 640);
    await peterPage.getByTestId('recipe-picture-0-rotate-left').click();
    await expect.poll(() => formPictures(peterPage)).toEqual([uploaded]);
    await peterPage.getByTestId('recipe-picture-0-rotate-right').click();
    await expectPictureSize(peterPage, 0, 480, 640);
    const [upright] = await formPictures(peterPage);
    await peterPage.getByTestId('recipe-submit').click();

    // Saving opens the changed Recipe, which stays his.
    await expect(latestToast(peterPage, 'recipe-form-notice')).toHaveText('Recept Hubová polievka bol uložený.');
    await expect(peterPage.getByTestId('recipe_title')).toHaveText('Hubová polievka');
    await expect(peterPage.getByTestId('recipe-section-0-ingredients').locator('li')).toHaveText(['300 g hríby']);
    await expect(peterPage.getByTestId('recipe-author')).toContainText('Pridal: peter,');
    await expect(peterPage.getByTestId('recipe-editor')).toContainText('Upravil: peter,');
    await closeToasts(peterPage);

    // A saved Picture is rotated too, but only saving the Recipe keeps the turn: Zrušiť leaves it as it was.
    await expect(peterPage.getByTestId('recipe-picture-0').locator('img')).toHaveAttribute('src', `/pictures/${upright}/small`);
    await peterPage.getByTestId('recipe_back').click();
    await editButtons.click();
    await peterPage.getByTestId('recipe-picture-0-rotate-left').click();
    await expectPictureSize(peterPage, 0, 640, 480);
    await peterPage.getByTestId('recipe-cancel').click();
    await editButtons.click();
    await expect.poll(() => formPictures(peterPage)).toEqual([upright]);
    // Two quick clicks turn it twice.
    await peterPage.getByTestId('recipe-picture-0-rotate-left').dblclick();
    await expect.poll(() => formPictures(peterPage)).not.toEqual([upright]);
    await expectPictureSize(peterPage, 0, 480, 640);
    const [turned] = await formPictures(peterPage);
    await peterPage.getByTestId('recipe-submit').click();
    await expect(peterPage.getByTestId('recipe-picture-0').locator('img')).toHaveAttribute('src', `/pictures/${turned}/small`);
    await closeToasts(peterPage);

    // The form deletes it with Odstrániť, between Uložiť and Zrušiť. It asks first; cancelling keeps the form open,
    // confirming deletes it and returns to Recepty.
    await peterPage.getByTestId('recipe_back').click();
    await editButtons.click();
    await expect(peterPage.getByTestId('recipe-form').getByRole('button', { name: /^(Uložiť|Odstrániť|Zrušiť)$/ })).toHaveText([
        'Uložiť',
        'Odstrániť',
        'Zrušiť'
    ]);
    await peterPage.getByTestId('recipe-delete').click();
    await expect(peterPage.getByTestId('recipe-delete-modal')).toContainText('Recept Hubová polievka bude natrvalo odstránený.');
    await peterPage.getByTestId('recipe-delete-modal_cancel').click();
    await expect(peterPage.getByTestId('recipe-name')).toHaveValue('Hubová polievka');
    await peterPage.getByTestId('recipe-delete').click();
    await peterPage.getByTestId('recipe-delete-modal_confirm').click();
    await expect(latestToast(peterPage, 'recipe-form-notice')).toHaveText('Recept Hubová polievka bol odstránený.');
    await expect(peterPage.getByTestId('recipes_title')).toBeVisible();
    await expect(peterPage.getByTestId(/^recipes-card-[0-9a-f-]+$/)).toHaveText(['Kapustnica']);
    await peterContext.close();
});
