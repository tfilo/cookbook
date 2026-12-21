import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import { categoriesService } from '../categories/categories.server';
import { Role } from '../generated/prisma/client';
import { tagsService } from '../tags/tags.server';
import { RecipeErrorCode } from './recipes.errors';
import type { RecipeInput } from './recipes.schema';
import { recipesService } from './recipes.server';

const NOW = '2026-12-21T10:00:00';
const LATER = '2026-12-21T11:30:00';
const MISSING_ID = '0193a5e2-7c1d-7000-8000-000000000000';

/** An Admin, the Categories Polievky and Dezerty, and the Tags Huby and Bezmäsité, by name. */
async function setUp() {
    const admin = await createTestUser('jana', NOW, { role: Role.ADMIN });
    const soups = await categoriesService.create(admin, { name: 'Polievky' });
    const desserts = await categoriesService.create(admin, { name: 'Dezerty' });
    const mushrooms = await tagsService.create(admin, { name: 'Huby' });
    const meatless = await tagsService.create(admin, { name: 'Bezmäsité' });
    return { admin, soups, desserts, mushrooms, meatless };
}

/** A Recipe with only what is required. */
function minimal(categoryId: string, name = 'Guláš'): RecipeInput {
    return { name, description: null, servings: null, categoryId, tagIds: [], method: null, sources: [] };
}

describe('create and get', () => {
    it.each([Role.CREATOR, Role.ADMIN])('a %s adds a Recipe, with them as Author and Editor', async (role) => {
        const { soups, mushrooms, meatless } = await setUp();
        const author = await createTestUser('peter', NOW, { role });
        const method = 'Hríby nakrájame.\n\n  Varíme 20 minút.\n';

        const { id } = await recipesService.create(
            author,
            {
                name: 'Hríbová polievka',
                description: 'Z čerstvých hríbov.',
                servings: 4,
                categoryId: soups.id,
                tagIds: [mushrooms.id, meatless.id],
                method,
                sources: ['https://example.com/hribova', 'babka Mária']
            },
            NOW
        );

        expect(await recipesService.get(id)).toEqual({
            id,
            name: 'Hríbová polievka',
            method,
            sources: ['https://example.com/hribova', 'babka Mária'],
            authorId: author.id,
            author: 'peter',
            createdAt: NOW,
            editor: 'peter',
            updatedAt: NOW
        });
    });

    it('opens a Recipe with nothing optional', async () => {
        const { admin, soups } = await setUp();

        const { id } = await recipesService.create(admin, minimal(soups.id), NOW);

        expect(await recipesService.get(id)).toMatchObject({ name: 'Guláš', method: null, sources: [] });
    });

    it('keeps the Sources in the order given', async () => {
        const { admin, soups } = await setUp();
        const sources = ['c', 'a', 'b', 'https://example.com'];

        const { id } = await recipesService.create(admin, { ...minimal(soups.id), sources }, NOW);

        expect((await recipesService.get(id)).sources).toEqual(sources);
    });

    it('refuses a Viewer and adds nothing', async () => {
        const { soups } = await setUp();
        const viewer = await createTestUser('eva', NOW);

        await expect(recipesService.create(viewer, minimal(soups.id), NOW)).rejects.toMatchObject({ code: RecipeErrorCode.FORBIDDEN });
        expect(await recipesService.list()).toEqual([]);
    });

    it('refuses a Category deleted meanwhile and adds nothing', async () => {
        const { admin } = await setUp();

        await expect(recipesService.create(admin, minimal(MISSING_ID), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.CATEGORY_NOT_FOUND
        });
        expect(await recipesService.list()).toEqual([]);
    });

    it('refuses an acting User deleted meanwhile like one without a session, and adds nothing', async () => {
        const { admin, soups } = await setUp();
        const gone = { ...admin, id: MISSING_ID };

        await expect(recipesService.create(gone, minimal(soups.id), NOW)).rejects.toMatchObject({ code: RecipeErrorCode.FORBIDDEN });
        expect(await recipesService.list()).toEqual([]);
    });

    it('refuses a Tag deleted meanwhile and adds nothing', async () => {
        const { admin, soups, mushrooms } = await setUp();

        await expect(
            recipesService.create(admin, { ...minimal(soups.id), tagIds: [mushrooms.id, MISSING_ID], sources: ['babka'] }, NOW)
        ).rejects.toMatchObject({ code: RecipeErrorCode.TAG_NOT_FOUND });
        expect(await recipesService.list()).toEqual([]);
    });

    it('refuses to open a Recipe that does not exist', async () => {
        await expect(recipesService.get(MISSING_ID)).rejects.toMatchObject({ code: RecipeErrorCode.NOT_FOUND });
    });
});

describe('list', () => {
    it('lists every Recipe as a card, the last changed first', async () => {
        const { admin, soups, desserts, mushrooms, meatless } = await setUp();
        const creator = await createTestUser('peter', NOW, { role: Role.CREATOR });
        const soup = await recipesService.create(
            creator,
            {
                ...minimal(soups.id, 'Hríbová polievka'),
                description: 'Z čerstvých hríbov.',
                tagIds: [mushrooms.id, meatless.id]
            },
            NOW
        );
        const cake = await recipesService.create(admin, minimal(desserts.id, 'Bábovka'), LATER);

        expect(await recipesService.list()).toEqual([
            { id: cake.id, name: 'Bábovka', description: null, category: 'Dezerty', tags: [] },
            // Tags sorted the Slovak way.
            { id: soup.id, name: 'Hríbová polievka', description: 'Z čerstvých hríbov.', category: 'Polievky', tags: ['Bezmäsité', 'Huby'] }
        ]);
    });

    it('lists nothing when there are no Recipes', async () => {
        expect(await recipesService.list()).toEqual([]);
    });
});

describe('formOptions', () => {
    it.each([Role.CREATOR, Role.ADMIN])('gives a %s every Category and Tag, sorted the Slovak way', async (role) => {
        const { soups, desserts, mushrooms, meatless } = await setUp();
        const user = await createTestUser('peter', NOW, { role });

        expect(await recipesService.formOptions(user)).toEqual({ categories: [desserts, soups], tags: [meatless, mushrooms] });
    });

    it('refuses a Viewer', async () => {
        await setUp();
        const viewer = await createTestUser('eva', NOW);

        await expect(recipesService.formOptions(viewer)).rejects.toMatchObject({ code: RecipeErrorCode.FORBIDDEN });
    });
});

describe('deleting what a Recipe uses', () => {
    it('refuses to delete a Category a Recipe is in', async () => {
        const { admin, soups } = await setUp();
        const { id } = await recipesService.create(admin, minimal(soups.id), NOW);

        await expect(categoriesService.remove(admin, soups.id)).rejects.toMatchObject({ code: 'IN_USE' });
        expect((await recipesService.list()).map((recipe) => recipe.id)).toEqual([id]);
    });

    it('counts the Recipes that have a Tag', async () => {
        const { admin, soups, mushrooms, meatless } = await setUp();
        await recipesService.create(admin, { ...minimal(soups.id), tagIds: [mushrooms.id, meatless.id] }, NOW);
        await recipesService.create(admin, { ...minimal(soups.id), tagIds: [mushrooms.id] }, NOW);

        expect(await tagsService.countRecipes(admin, mushrooms.id)).toBe(2);
        expect(await tagsService.countRecipes(admin, meatless.id)).toBe(1);
    });

    it('counts no Recipes for an unused or deleted Tag', async () => {
        const { admin, mushrooms } = await setUp();

        expect(await tagsService.countRecipes(admin, mushrooms.id)).toBe(0);
        expect(await tagsService.countRecipes(admin, MISSING_ID)).toBe(0);
    });

    it.each([Role.CREATOR, Role.VIEWER])('refuses to count for a %s', async (role) => {
        const { mushrooms } = await setUp();
        const user = await createTestUser('peter', NOW, { role });

        await expect(tagsService.countRecipes(user, mushrooms.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('deletes a Tag that Recipes have, removing it from them', async () => {
        const { admin, soups, mushrooms, meatless } = await setUp();
        await recipesService.create(admin, { ...minimal(soups.id), tagIds: [mushrooms.id, meatless.id] }, NOW);

        await tagsService.remove(admin, mushrooms.id);

        expect((await recipesService.list()).map((recipe) => recipe.tags)).toEqual([['Bezmäsité']]);
    });
});
