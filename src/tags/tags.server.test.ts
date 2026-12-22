import { describe, expect, it } from 'vitest';
import { MISSING_ID, recipeInput } from '../../test/recipe-fixtures';
import { createTestUser } from '../../test/test-user';
import { categoriesService } from '../categories/categories.server';
import { Role } from '../generated/prisma/client';
import { recipesService } from '../recipes/recipes.server';
import { tagsService } from './tags.server';

const NOW = '2026-12-21T10:00:00';

/** An Admin, the Category Polievky and the Tags Huby and Bezmäsité. */
async function setUp() {
    const admin = await createTestUser('jana', NOW, { role: Role.ADMIN });
    const soups = await categoriesService.create(admin, { name: 'Polievky' });
    const mushrooms = await tagsService.create(admin, { name: 'Huby' });
    const meatless = await tagsService.create(admin, { name: 'Bezmäsité' });
    return { admin, soups, mushrooms, meatless };
}

describe('countRecipes', () => {
    it('counts the Recipes that have a Tag', async () => {
        const { admin, soups, mushrooms, meatless } = await setUp();
        await recipesService.create(admin, recipeInput(soups.id, { tagIds: [mushrooms.id, meatless.id] }), NOW);
        await recipesService.create(admin, recipeInput(soups.id, { tagIds: [mushrooms.id] }), NOW);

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
});
