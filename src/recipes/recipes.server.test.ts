import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import { categoriesService } from '../categories/categories.server';
import { Role } from '../generated/prisma/client';
import { tagsService } from '../tags/tags.server';
import { UnitErrorCode } from '../units/units.errors';
import { unitGroupsService, unitsService } from '../units/units.server';
import { RecipeErrorCode } from './recipes.errors';
import type { RecipeInput } from './recipes.schema';
import { recipesService } from './recipes.server';

const NOW = '2026-12-21T10:00:00';
const LATER = '2026-12-21T11:30:00';
const MISSING_ID = '0193a5e2-7c1d-7000-8000-000000000000';

/**
 * An Admin, the Categories Polievky and Dezerty, the Tags Huby and Bezmäsité, and the Units Gram and Kus, which require
 * a quantity, and Štipka, which does not, by name.
 */
async function setUp() {
    const admin = await createTestUser('jana', NOW, { role: Role.ADMIN });
    const soups = await categoriesService.create(admin, { name: 'Polievky' });
    const desserts = await categoriesService.create(admin, { name: 'Dezerty' });
    const mushrooms = await tagsService.create(admin, { name: 'Huby' });
    const meatless = await tagsService.create(admin, { name: 'Bezmäsité' });
    const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
    const other = await unitGroupsService.create(admin, { name: 'Ostatné' });
    const gram = await unitsService.create(admin, { name: 'Gram', abbreviation: 'g', unitGroupId: mass.id, requiresQuantity: true });
    const piece = await unitsService.create(admin, { name: 'Kus', abbreviation: 'ks', unitGroupId: other.id, requiresQuantity: true });
    const pinch = await unitsService.create(admin, { name: 'Štipka', abbreviation: 'št.', unitGroupId: other.id, requiresQuantity: false });
    return { admin, soups, desserts, mushrooms, meatless, gram, piece, pinch };
}

/** A Recipe with only what is required. */
function minimal(categoryId: string, name = 'Guláš'): RecipeInput {
    return { name, description: null, servings: null, categoryId, tagIds: [], method: null, sources: [], sections: [] };
}

/** A Section with only Ingredients, each as [name, Unit id, quantity]. */
function section(name: string, ingredients: [string, string, string | null][]): RecipeInput['sections'][number] {
    return { name, method: null, ingredients: ingredients.map(([name, unitId, quantity]) => ({ name, unitId, quantity })) };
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
                sources: ['https://example.com/hribova', 'babka Mária'],
                sections: []
            },
            NOW
        );

        expect(await recipesService.get(id)).toEqual({
            id,
            name: 'Hríbová polievka',
            sections: [],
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

        expect(await recipesService.get(id)).toMatchObject({ name: 'Guláš', sections: [], method: null, sources: [] });
    });

    it('keeps the Sections and their Ingredients in the order given, with exact quantities', async () => {
        const { admin, soups, gram, piece, pinch } = await setUp();
        const method = 'Mäso opečieme.\n\n  Podlejeme.\n';
        const sections = [
            {
                ...section('Mäso', [
                    ['hovädzie', gram.id, '500'],
                    ['cibuľa', piece.id, '2'],
                    ['soľ', pinch.id, null]
                ]),
                method
            },
            section('Omáčka', [
                ['múka', gram.id, '0.5'],
                ['smotana', gram.id, '99999.99'],
                ['korenie', pinch.id, '1.25']
            ]),
            { name: 'Podávanie', ingredients: [], method: 'Podávame s chlebom.' }
        ];

        const { id } = await recipesService.create(admin, { ...minimal(soups.id), sections }, NOW);

        expect((await recipesService.get(id)).sections).toEqual([
            {
                name: 'Mäso',
                method,
                ingredients: [
                    { name: 'hovädzie', quantity: '500', unit: 'g' },
                    { name: 'cibuľa', quantity: '2', unit: 'ks' },
                    { name: 'soľ', quantity: null, unit: 'št.' }
                ]
            },
            {
                name: 'Omáčka',
                method: null,
                ingredients: [
                    { name: 'múka', quantity: '0.5', unit: 'g' },
                    { name: 'smotana', quantity: '99999.99', unit: 'g' },
                    { name: 'korenie', quantity: '1.25', unit: 'št.' }
                ]
            },
            { name: 'Podávanie', method: 'Podávame s chlebom.', ingredients: [] }
        ]);
    });

    it('refuses an Ingredient without the quantity its Unit requires, saying which one, and adds nothing', async () => {
        const { admin, soups, gram, pinch } = await setUp();
        const sections = [
            section('Mäso', [['soľ', pinch.id, null]]),
            section('Omáčka', [
                ['múka', gram.id, '1'],
                ['maslo', gram.id, null]
            ])
        ];

        await expect(recipesService.create(admin, { ...minimal(soups.id), sections }, NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.QUANTITY_REQUIRED,
            ingredient: { section: 1, ingredient: 1 }
        });
        expect(await recipesService.list()).toEqual([]);
    });

    it('refuses an Ingredient whose Unit was deleted meanwhile, saying which one, and adds nothing', async () => {
        const { admin, soups, gram } = await setUp();
        const sections = [
            section('Mäso', [
                ['múka', gram.id, '1'],
                ['maslo', MISSING_ID, '1']
            ])
        ];

        await expect(recipesService.create(admin, { ...minimal(soups.id), sections }, NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.UNIT_NOT_FOUND,
            ingredient: { section: 0, ingredient: 1 }
        });
        expect(await recipesService.list()).toEqual([]);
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
        const { admin, soups, desserts } = await setUp();
        const creator = await createTestUser('peter', NOW, { role: Role.CREATOR });
        const soup = await recipesService.create(
            creator,
            { ...minimal(soups.id, 'Hríbová polievka'), description: 'Z čerstvých hríbov.' },
            NOW
        );
        const cake = await recipesService.create(admin, minimal(desserts.id, 'Bábovka'), LATER);

        expect(await recipesService.list()).toEqual([
            { id: cake.id, name: 'Bábovka', description: null },
            { id: soup.id, name: 'Hríbová polievka', description: 'Z čerstvých hríbov.' }
        ]);
    });

    it('lists nothing when there are no Recipes', async () => {
        expect(await recipesService.list()).toEqual([]);
    });
});

describe('formOptions', () => {
    it.each([Role.CREATOR, Role.ADMIN])('gives a %s every Category, Tag and Unit, sorted the Slovak way', async (role) => {
        const { soups, desserts, mushrooms, meatless, gram, piece, pinch } = await setUp();
        const user = await createTestUser('peter', NOW, { role });
        const option = ({ id, name, abbreviation, requiresQuantity, unitGroupName }: typeof gram) => ({
            id,
            name,
            abbreviation,
            requiresQuantity,
            unitGroupName
        });

        expect(await recipesService.formOptions(user)).toEqual({
            categories: [desserts, soups],
            tags: [meatless, mushrooms],
            units: [option(gram), option(piece), option(pinch)]
        });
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

    it('refuses to delete a Unit an Ingredient uses, and deletes it once no Recipe uses it', async () => {
        const { admin, soups, gram, pinch } = await setUp();
        await recipesService.create(admin, { ...minimal(soups.id), sections: [section('Cesto', [['soľ', pinch.id, null]])] }, NOW);

        await expect(unitsService.remove(admin, pinch.id)).rejects.toMatchObject({ code: UnitErrorCode.IN_USE });
        await unitsService.remove(admin, gram.id);
        expect((await unitsService.list(admin)).map((unit) => unit.name)).toEqual(['Kus', 'Štipka']);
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

    it('deletes a Tag that Recipes have, keeping the Recipes and their other Tags', async () => {
        const { admin, soups, mushrooms, meatless } = await setUp();
        const { id } = await recipesService.create(admin, { ...minimal(soups.id), tagIds: [mushrooms.id, meatless.id] }, NOW);

        await tagsService.remove(admin, mushrooms.id);

        expect((await recipesService.list()).map((recipe) => recipe.id)).toEqual([id]);
        expect(await tagsService.countRecipes(admin, meatless.id)).toBe(1);
    });
});
