import { describe, expect, it } from 'vitest';
import { asUpload, solidPicture, storedPictureFiles } from '../../test/pictures';
import { MISSING_ID, recipeInput } from '../../test/recipe-fixtures';
import { createTestUser } from '../../test/test-user';
import type { SessionUser } from '../auth/auth.types';
import { categoriesService } from '../categories/categories.server';
import { db } from '../db.server';
import { Role } from '../generated/prisma/client';
import { DEFAULT_RECIPE_SEARCH } from './recipe-search.schema';
import { deleteAbandonedPictureUploads, picturesService } from './pictures.server';
import { RecipeErrorCode } from './recipes.errors';
import type { RecipeInput } from './recipes.schema';
import { recipesService } from './recipes.server';

const NOW = '2026-12-22T10:00:00';
const LATER = '2026-12-22T11:30:00';

/** An Admin, the Creator Peter, the Viewer Eva and the Category Polievky. */
async function setUp() {
    const admin = await createTestUser('jana', NOW, { role: Role.ADMIN });
    const peter = await createTestUser('peter', NOW, { role: Role.CREATOR });
    const eva = await createTestUser('eva', NOW);
    const soups = await categoriesService.create(admin, { name: 'Polievky' });
    return { admin, peter, eva, soups };
}

/** Uploads `count` pictures as `actor`, at `time`, and returns their ids in the order uploaded. */
async function upload(actor: SessionUser, count: number, time = NOW): Promise<string[]> {
    const ids: string[] = [];
    for (let shade = 0; shade < count; shade++) {
        ids.push((await picturesService.upload(actor, asUpload(await solidPicture(60, 40, 'png', shade * 10)), time)).id);
    }
    return ids;
}

/** A Recipe with only what is required and the Pictures `pictureIds`. */
function recipe(categoryId: string, pictureIds: string[], name = 'Guláš'): RecipeInput {
    return recipeInput(categoryId, { name, pictureIds });
}

/** The ids of every Picture whose files are stored under UPLOAD_DIR. */
async function storedPictures(): Promise<string[]> {
    const files = await storedPictureFiles();
    return [...new Set(files.map((file) => file.replace(/-(small|large)\.webp$/, '')))];
}

describe('attaching Pictures', () => {
    it('attaches the pending uploads a new Recipe names, in the order given, the first as the cover', async () => {
        const { peter, soups } = await setUp();
        const [first, second, third] = await upload(peter, 3);

        const { id } = await recipesService.create(peter, recipe(soups.id, [third, first, second]), NOW);

        expect((await recipesService.get(id)).pictures).toEqual([third, first, second]);
        expect((await recipesService.forEdit(peter, id)).pictureIds).toEqual([third, first, second]);
        expect((await recipesService.search(DEFAULT_RECIPE_SEARCH)).recipes).toEqual([expect.objectContaining({ id, coverId: third })]);
    });

    it('gives a Recipe without Pictures no cover, so its card keeps the placeholder', async () => {
        const { peter, soups } = await setUp();

        const { id } = await recipesService.create(peter, recipe(soups.id, []), NOW);

        expect((await recipesService.get(id)).pictures).toEqual([]);
        expect((await recipesService.search(DEFAULT_RECIPE_SEARCH)).recipes).toEqual([expect.objectContaining({ id, coverId: null })]);
    });

    it('shows attached Pictures to every User, a Viewer included', async () => {
        const { peter, eva, soups } = await setUp();
        const [pictureId] = await upload(peter, 1);
        await recipesService.create(peter, recipe(soups.id, [pictureId]), NOW);

        expect(await picturesService.read(eva, pictureId, 'small')).toBeInstanceOf(Buffer);
        expect(await picturesService.read(eva, pictureId, 'large')).toBeInstanceOf(Buffer);
    });

    it('attaches 20 Pictures', async () => {
        const { peter, soups } = await setUp();
        const ids = await upload(peter, 20);

        const { id } = await recipesService.create(peter, recipe(soups.id, ids), NOW);

        expect((await recipesService.get(id)).pictures).toEqual(ids);
    });

    it("refuses someone else's pending upload, and adds nothing", async () => {
        const { admin, peter, soups } = await setUp();
        const [janas] = await upload(admin, 1);

        await expect(recipesService.create(peter, recipe(soups.id, [janas]), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.PICTURE_NOT_FOUND
        });
        expect(await db.recipe.count()).toBe(0);
        expect(await db.picture.findUniqueOrThrow({ where: { id: janas } })).toMatchObject({ recipeId: null, uploaderId: admin.id });
    });

    it('refuses a Picture of another Recipe, and changes neither', async () => {
        const { peter, soups } = await setUp();
        const [pictureId] = await upload(peter, 1);
        const soup = await recipesService.create(peter, recipe(soups.id, [pictureId], 'Kapustnica'), NOW);

        await expect(recipesService.create(peter, recipe(soups.id, [pictureId]), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.PICTURE_NOT_FOUND
        });
        expect((await recipesService.get(soup.id)).pictures).toEqual([pictureId]);
        expect(await db.recipe.count()).toBe(1);
    });

    it('refuses a Picture that does not exist, such as a pending upload already deleted', async () => {
        const { peter, soups } = await setUp();
        const [pictureId] = await upload(peter, 1);

        await expect(recipesService.create(peter, recipe(soups.id, [pictureId, MISSING_ID]), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.PICTURE_NOT_FOUND
        });
        expect(await db.recipe.count()).toBe(0);
        expect(await db.picture.findUniqueOrThrow({ where: { id: pictureId } })).toMatchObject({ recipeId: null, position: null });
    });

    it('lets only one of two overlapping saves attach the same pending upload', async () => {
        const { peter, soups } = await setUp();
        const [pictureId] = await upload(peter, 1);

        const results = await Promise.allSettled([
            recipesService.create(peter, recipe(soups.id, [pictureId], 'Kapustnica'), NOW),
            recipesService.create(peter, recipe(soups.id, [pictureId], 'Guláš'), NOW)
        ]);

        expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
        expect(results.find((result) => result.status === 'rejected')).toMatchObject({
            reason: { code: RecipeErrorCode.PICTURE_NOT_FOUND }
        });
        expect(await db.recipe.count()).toBe(1);
    });
});

describe('changing the Pictures of a Recipe', () => {
    it('reorders its Pictures, adds pending uploads among them and deletes the ones it no longer names, with their files', async () => {
        const { admin, peter, soups } = await setUp();
        const [first, second, third] = await upload(peter, 3);
        const { id } = await recipesService.create(peter, recipe(soups.id, [first, second, third]), NOW);
        // An Admin changes Peter's Recipe, adding a picture of their own.
        const [added] = await upload(admin, 1);

        await recipesService.update(admin, id, recipe(soups.id, [third, added, first]), LATER);

        expect((await recipesService.get(id)).pictures).toEqual([third, added, first]);
        expect((await recipesService.search(DEFAULT_RECIPE_SEARCH)).recipes).toEqual([expect.objectContaining({ coverId: third })]);
        expect(await db.picture.findUnique({ where: { id: second } })).toBeNull();
        expect(await storedPictures()).toEqual([first, third, added].sort());
    });

    it('replaces a Picture with the turned copy of it, made by an Admin from the Recipe of someone else', async () => {
        const { admin, peter, soups } = await setUp();
        const [first, second] = await upload(peter, 2);
        const { id } = await recipesService.create(peter, recipe(soups.id, [first, second]), NOW);
        const turned = await picturesService.rotate(admin, first, 90, LATER);
        // Until the Recipe is saved, it keeps the Picture as it was.
        expect((await recipesService.get(id)).pictures).toEqual([first, second]);

        await recipesService.update(admin, id, recipe(soups.id, [turned.id, second]), LATER);

        expect((await recipesService.get(id)).pictures).toEqual([turned.id, second]);
        expect(await storedPictures()).toEqual([second, turned.id].sort());
    });

    it('removes every Picture, and the card shows the placeholder again', async () => {
        const { peter, soups } = await setUp();
        const ids = await upload(peter, 2);
        const { id } = await recipesService.create(peter, recipe(soups.id, ids), NOW);

        await recipesService.update(peter, id, recipe(soups.id, []), LATER);

        expect((await recipesService.get(id)).pictures).toEqual([]);
        expect((await recipesService.search(DEFAULT_RECIPE_SEARCH)).recipes).toEqual([expect.objectContaining({ coverId: null })]);
        expect(await storedPictures()).toEqual([]);
        await expect(picturesService.read(peter, ids[0], 'small')).rejects.toMatchObject({ code: RecipeErrorCode.PICTURE_NOT_FOUND });
    });

    it('changes nothing when refused, and keeps every file', async () => {
        const { admin, peter, soups } = await setUp();
        const [first, second] = await upload(peter, 2);
        const { id } = await recipesService.create(peter, recipe(soups.id, [first, second]), NOW);
        const [janas] = await upload(admin, 1);

        // Peter names Jana's pending upload, which is not his to attach.
        await expect(recipesService.update(peter, id, recipe(soups.id, [second, janas]), LATER)).rejects.toMatchObject({
            code: RecipeErrorCode.PICTURE_NOT_FOUND
        });

        expect((await recipesService.get(id)).pictures).toEqual([first, second]);
        expect(await storedPictures()).toEqual([first, second, janas].sort());
    });

    it('refuses a Creator the Pictures of a Recipe that is not theirs, and keeps them', async () => {
        const { admin, peter, soups } = await setUp();
        const [pictureId] = await upload(admin, 1);
        const { id } = await recipesService.create(admin, recipe(soups.id, [pictureId]), NOW);

        await expect(recipesService.update(peter, id, recipe(soups.id, []), LATER)).rejects.toMatchObject({
            code: RecipeErrorCode.FORBIDDEN
        });
        expect((await recipesService.get(id)).pictures).toEqual([pictureId]);
        expect(await storedPictures()).toEqual([pictureId]);
    });
});

describe('deleting a Recipe', () => {
    it("deletes its Pictures with their files, and keeps other Recipes' Pictures and pending uploads", async () => {
        const { peter, soups } = await setUp();
        const [first, second, kept, pending] = await upload(peter, 4);
        const { id } = await recipesService.create(peter, recipe(soups.id, [first, second]), NOW);
        await recipesService.create(peter, recipe(soups.id, [kept], 'Kapustnica'), NOW);

        await recipesService.remove(peter, id);

        expect(await db.picture.count({ where: { id: { in: [first, second] } } })).toBe(0);
        expect(await storedPictures()).toEqual([kept, pending].sort());
    });
});

describe('deleteAbandonedPictureUploads', () => {
    it('deletes the pending uploads at least 24 hours old with their files, and keeps newer ones and attached Pictures', async () => {
        const { peter, soups } = await setUp();
        const [abandoned] = await upload(peter, 1, '2026-12-21T10:00:00');
        const [attached] = await upload(peter, 1, '2026-12-20T08:00:00');
        await recipesService.create(peter, recipe(soups.id, [attached]), NOW);
        const [recent] = await upload(peter, 1, '2026-12-21T10:00:01');

        expect(await deleteAbandonedPictureUploads(NOW)).toBe(1);

        expect(await db.picture.findUnique({ where: { id: abandoned } })).toBeNull();
        expect(await storedPictures()).toEqual([attached, recent].sort());
    });

    it('lets a save that names a deleted pending upload be refused', async () => {
        const { peter, soups } = await setUp();
        const [pictureId] = await upload(peter, 1, '2026-12-21T09:00:00');
        await deleteAbandonedPictureUploads(NOW);

        await expect(recipesService.create(peter, recipe(soups.id, [pictureId]), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.PICTURE_NOT_FOUND
        });
    });

    it('deletes nothing when there is nothing to delete, and can run again', async () => {
        await setUp();

        expect(await deleteAbandonedPictureUploads(NOW)).toBe(0);
        expect(await deleteAbandonedPictureUploads(NOW)).toBe(0);
    });
});

describe('names and covers of given Recipes', () => {
    it('gives the name and the first Picture of each Recipe that exists, and leaves out the others', async () => {
        const { peter, soups } = await setUp();
        const [first, second] = await upload(peter, 2);
        const goulash = await recipesService.create(peter, recipe(soups.id, [second, first]), NOW);
        const broth = await recipesService.create(peter, recipe(soups.id, [], 'Vývar'), NOW);
        await recipesService.create(peter, recipe(soups.id, [], 'Kapustnica'), NOW);

        const covers = await recipesService.covers([broth.id, MISSING_ID, goulash.id]);

        expect(covers).toHaveLength(2);
        expect(covers).toEqual(
            expect.arrayContaining([
                { id: goulash.id, name: 'Guláš', coverId: second },
                { id: broth.id, name: 'Vývar', coverId: null }
            ])
        );
    });

    it('gives none for no ids', async () => {
        expect(await recipesService.covers([])).toEqual([]);
    });
});
