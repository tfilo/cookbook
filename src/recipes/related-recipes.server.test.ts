import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import type { SessionUser } from '../auth/auth.types';
import { categoriesService } from '../categories/categories.server';
import { Role } from '../generated/prisma/client';
import { unitGroupsService, unitsService } from '../units/units.server';
import { RecipeErrorCode } from './recipes.errors';
import type { RecipeInput } from './recipes.schema';
import { recipesService } from './recipes.server';

const NOW = '2026-12-22T10:00:00';
const LATER = '2026-12-22T11:30:00';
const MISSING_ID = '0193a5e2-7c1d-7000-8000-000000000000';

/** An Admin, the Creator Peter, the Viewer Eva, the Category Prílohy and the Unit Gram. */
async function setUp() {
    const admin = await createTestUser('jana', NOW, { role: Role.ADMIN });
    const peter = await createTestUser('peter', NOW, { role: Role.CREATOR });
    const eva = await createTestUser('eva', NOW);
    const sides = await categoriesService.create(admin, { name: 'Prílohy' });
    const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
    const gram = await unitsService.create(admin, { name: 'Gram', abbreviation: 'g', unitGroupId: mass.id, requiresQuantity: true });
    return { admin, peter, eva, sides, gram };
}

type Fixture = Awaited<ReturnType<typeof setUp>>;

/** Adds, as `actor`, a Recipe named `name` with the Related recipes `relatedIds` and anything else in `change`. Returns its id. */
async function add(
    { sides }: Fixture,
    actor: SessionUser,
    name: string,
    relatedIds: string[] = [],
    change: Partial<RecipeInput> = {}
): Promise<string> {
    const input: RecipeInput = {
        name,
        description: null,
        servings: null,
        categoryId: sides.id,
        tagIds: [],
        sources: [],
        sections: [],
        pictureIds: [],
        relatedIds,
        ...change
    };
    return (await recipesService.create(actor, input, NOW)).id;
}

/** Changes the Related recipes of the Recipe `id` as the Admin, keeping the rest as the form opens it. */
async function relate({ admin }: Fixture, id: string, relatedIds: string[]) {
    const { name, categoryId } = await recipesService.forEdit(admin, id);
    return recipesService.update(
        admin,
        id,
        { name, description: null, servings: null, categoryId, tagIds: [], sources: [], sections: [], pictureIds: [], relatedIds },
        LATER
    );
}

describe('saving Related recipes', () => {
    it('saves them in the order picked, any User’s, and opens them in the form in that order', async () => {
        const fixture = await setUp();
        const { admin, peter } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        const salad = await add(fixture, peter, 'Uhorkový šalát');

        // Peter, a Creator, picks the Admin’s Recipe too.
        const id = await add(fixture, peter, 'Rezeň', [salad, potatoes]);

        expect((await recipesService.forEdit(peter, id)).relatedIds).toEqual([salad, potatoes]);
        expect((await recipesService.get(id)).related.map((related) => related.name)).toEqual(['Uhorkový šalát', 'Pečené zemiaky']);
    });

    it('replaces them when the Recipe is changed', async () => {
        const fixture = await setUp();
        const { admin } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        const salad = await add(fixture, admin, 'Uhorkový šalát');
        const rice = await add(fixture, admin, 'Ryža');
        const id = await add(fixture, admin, 'Rezeň', [potatoes, salad]);

        await relate(fixture, id, [rice, potatoes]);

        expect((await recipesService.forEdit(admin, id)).relatedIds).toEqual([rice, potatoes]);
        await relate(fixture, id, []);
        expect((await recipesService.get(id)).related).toEqual([]);
    });

    it('refuses a Recipe as its own Related recipe, and changes nothing', async () => {
        const fixture = await setUp();
        const { admin } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        const id = await add(fixture, admin, 'Rezeň', [potatoes]);

        await expect(relate(fixture, id, [potatoes, id])).rejects.toMatchObject({ code: RecipeErrorCode.RELATED_RECIPE_SELF });

        expect((await recipesService.forEdit(admin, id)).relatedIds).toEqual([potatoes]);
    });

    it('refuses the same Related recipe twice, and changes nothing', async () => {
        const fixture = await setUp();
        const { admin } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        const id = await add(fixture, admin, 'Rezeň', [potatoes]);

        await expect(relate(fixture, id, [potatoes, potatoes])).rejects.toMatchObject({ code: RecipeErrorCode.RELATED_RECIPE_DUPLICATE });
        await expect(add(fixture, admin, 'Guláš', [potatoes, potatoes])).rejects.toMatchObject({
            code: RecipeErrorCode.RELATED_RECIPE_DUPLICATE
        });

        expect((await recipesService.forEdit(admin, id)).relatedIds).toEqual([potatoes]);
    });

    it('refuses a Related recipe deleted meanwhile, adding and changing nothing', async () => {
        const fixture = await setUp();
        const { admin } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        const id = await add(fixture, admin, 'Rezeň', [potatoes]);

        await expect(add(fixture, admin, 'Guláš', [potatoes, MISSING_ID])).rejects.toMatchObject({
            code: RecipeErrorCode.RELATED_RECIPE_NOT_FOUND
        });
        await expect(relate(fixture, id, [MISSING_ID])).rejects.toMatchObject({ code: RecipeErrorCode.RELATED_RECIPE_NOT_FOUND });

        expect((await recipesService.search({ q: 'Guláš', category: '', tags: [], sort: 'name', order: 'asc', page: 1 })).total).toBe(0);
        expect((await recipesService.forEdit(admin, id)).relatedIds).toEqual([potatoes]);
    });
});

describe('deleting a Recipe', () => {
    it('removes every reference to it, keeping the Recipes that referred to it and their other Related recipes', async () => {
        const fixture = await setUp();
        const { admin, peter } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        const salad = await add(fixture, admin, 'Uhorkový šalát');
        const schnitzel = await add(fixture, peter, 'Rezeň', [potatoes, salad]);
        const fish = await add(fixture, admin, 'Ryba', [potatoes]);

        await recipesService.remove(admin, potatoes);

        expect((await recipesService.forEdit(peter, schnitzel)).relatedIds).toEqual([salad]);
        expect((await recipesService.get(schnitzel)).related.map((related) => related.name)).toEqual(['Uhorkový šalát']);
        expect((await recipesService.get(fish)).related).toEqual([]);
    });

    it('removes its own references, keeping its Related recipes', async () => {
        const fixture = await setUp();
        const { admin } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        const schnitzel = await add(fixture, admin, 'Rezeň', [potatoes]);

        await recipesService.remove(admin, schnitzel);

        expect((await recipesService.get(potatoes)).name).toBe('Pečené zemiaky');
    });
});

describe('the Recipe page', () => {
    it('gives each Related recipe in full, without its short description, Category, Tags or own Related recipes', async () => {
        const fixture = await setUp();
        const { admin, peter, gram } = fixture;
        const oil = await add(fixture, admin, 'Olej');
        const potatoes = await add(fixture, peter, 'Pečené zemiaky', [oil], {
            description: 'Chrumkavé.',
            servings: 2,
            sources: ['babka Mária'],
            sections: [{ name: null, ingredients: [{ name: 'zemiaky', unitId: gram.id, quantity: '500' }], method: 'Pečieme 40 minút.' }]
        });
        const id = await add(fixture, admin, 'Rezeň', [potatoes]);

        const recipe = await recipesService.get(id);

        expect(recipe.related).toEqual([
            {
                id: potatoes,
                name: 'Pečené zemiaky',
                servings: 2,
                sections: [{ name: null, ingredients: [{ name: 'zemiaky', quantity: '500', unit: 'g' }], method: 'Pečieme 40 minút.' }],
                pictures: [],
                sources: ['babka Mária'],
                author: 'peter',
                createdAt: NOW,
                editor: 'peter',
                updatedAt: NOW
            }
        ]);
    });

    it('does not show a Recipe’s page the Recipes that refer to it', async () => {
        const fixture = await setUp();
        const { admin } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        await add(fixture, admin, 'Rezeň', [potatoes]);

        expect((await recipesService.get(potatoes)).related).toEqual([]);
    });
});

describe('the Related recipes autocomplete', () => {
    it('offers any User’s Recipes whose name matches, whatever the letter case and accents, sorted by name', async () => {
        const fixture = await setUp();
        const { admin, peter } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        const mashed = await add(fixture, peter, 'Zemiaková kaša');
        await add(fixture, admin, 'Ryža', [], { description: 'Bez zemiakov.' });

        expect(await recipesService.relatedOptions(peter, { q: 'ZEMIAK', page: 0, pageSize: 10 })).toEqual({
            options: [
                { id: potatoes, name: 'Pečené zemiaky' },
                { id: mashed, name: 'Zemiaková kaša' }
            ],
            hasNextPage: false
        });
        expect((await recipesService.relatedOptions(peter, { q: 'pecene', page: 0, pageSize: 10 })).options).toEqual([
            { id: potatoes, name: 'Pečené zemiaky' }
        ]);
    });

    it('never offers the Recipe being changed', async () => {
        const fixture = await setUp();
        const { admin } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');
        const mashed = await add(fixture, admin, 'Zemiaková kaša');

        expect((await recipesService.relatedOptions(admin, { q: '', page: 0, pageSize: 10, excludeId: potatoes })).options).toEqual([
            { id: mashed, name: 'Zemiaková kaša' }
        ]);
    });

    it('offers them a page at a time, saying whether another follows', async () => {
        const fixture = await setUp();
        const { admin } = fixture;
        for (const name of ['A', 'B', 'C', 'D', 'E']) {
            await add(fixture, admin, name);
        }

        const page = async (number: number) => {
            const { options, hasNextPage } = await recipesService.relatedOptions(admin, { q: '', page: number, pageSize: 2 });
            return { names: options.map((option) => option.name), hasNextPage };
        };

        expect(await page(0)).toEqual({ names: ['A', 'B'], hasNextPage: true });
        expect(await page(2)).toEqual({ names: ['E'], hasNextPage: false });
        expect(await page(3)).toEqual({ names: [], hasNextPage: false });
    });

    it('treats %, _ and \\ in the search text as themselves', async () => {
        const fixture = await setUp();
        const { admin } = fixture;
        await add(fixture, admin, 'Pečené zemiaky');

        expect((await recipesService.relatedOptions(admin, { q: '%', page: 0, pageSize: 10 })).options).toEqual([]);
        expect((await recipesService.relatedOptions(admin, { q: '_', page: 0, pageSize: 10 })).options).toEqual([]);
    });

    it('names a picked Recipe, or nothing once it was deleted', async () => {
        const fixture = await setUp();
        const { admin, peter } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');

        expect(await recipesService.relatedName(peter, potatoes)).toEqual({ id: potatoes, name: 'Pečené zemiaky' });
        await recipesService.remove(admin, potatoes);
        expect(await recipesService.relatedName(peter, potatoes)).toBeNull();
    });

    it('refuses a Viewer, who adds no Recipes', async () => {
        const fixture = await setUp();
        const { admin, eva } = fixture;
        const potatoes = await add(fixture, admin, 'Pečené zemiaky');

        await expect(recipesService.relatedOptions(eva, { q: '', page: 0, pageSize: 10 })).rejects.toMatchObject({
            code: RecipeErrorCode.FORBIDDEN
        });
        await expect(recipesService.relatedName(eva, potatoes)).rejects.toMatchObject({ code: RecipeErrorCode.FORBIDDEN });
    });
});
