import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import { categoriesService } from '../categories/categories.server';
import { Role } from '../generated/prisma/client';
import { tagsService } from '../tags/tags.server';
import { unitGroupsService, unitsService } from '../units/units.server';
import { DEFAULT_RECIPE_SEARCH, RECIPES_PAGE_SIZE, type RecipeSearch } from './recipe-search.schema';
import type { RecipeInput } from './recipes.schema';
import { recipesService } from './recipes.server';

const NOW = '2026-12-21T10:00:00';
const MISSING_ID = '0193a5e2-7c1d-7000-8000-000000000000';

/** An Admin, the Categories Polievky and Dezerty, the Tags Huby, Bezmäsité and Rýchle, and the Unit Gram. */
async function setUp() {
    const admin = await createTestUser('jana', NOW, { role: Role.ADMIN });
    const soups = await categoriesService.create(admin, { name: 'Polievky' });
    const desserts = await categoriesService.create(admin, { name: 'Dezerty' });
    const mushrooms = await tagsService.create(admin, { name: 'Huby' });
    const meatless = await tagsService.create(admin, { name: 'Bezmäsité' });
    const quick = await tagsService.create(admin, { name: 'Rýchle' });
    const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
    const gram = await unitsService.create(admin, { name: 'Gram', abbreviation: 'g', unitGroupId: mass.id, requiresQuantity: true });
    return { admin, soups, desserts, mushrooms, meatless, quick, gram };
}

type Fixture = Awaited<ReturnType<typeof setUp>>;

/** Adds a Recipe at `time` and changes it at `changed`, when given. Returns its id. */
async function add(
    { admin }: Fixture,
    recipe: Partial<RecipeInput> & Pick<RecipeInput, 'name' | 'categoryId'>,
    time = NOW,
    changed?: string
): Promise<string> {
    const input: RecipeInput = { description: null, servings: null, tagIds: [], method: null, sources: [], sections: [], ...recipe };
    const { id } = await recipesService.create(admin, input, time);
    if (changed) {
        await recipesService.update(admin, id, input, changed);
    }
    return id;
}

/** One Section with Ingredients of the given names, 100 g each. */
const ingredients = (gramId: string, ...names: string[]): RecipeInput['sections'] => [
    { name: 'Suroviny', method: null, ingredients: names.map((name) => ({ name, unitId: gramId, quantity: '100' })) }
];

/** The names of the Recipes Recepty shows for `search`, in order. */
async function names(search: Partial<RecipeSearch> = {}) {
    const { recipes } = await recipesService.search({ ...DEFAULT_RECIPE_SEARCH, ...search });
    return recipes.map((recipe) => recipe.name);
}

describe('search', () => {
    it('shows each Recipe as a card with the total count', async () => {
        const fixture = await setUp();
        const id = await add(fixture, { name: 'Hríbová polievka', description: 'Z čerstvých hríbov.', categoryId: fixture.soups.id });

        expect(await recipesService.search(DEFAULT_RECIPE_SEARCH)).toEqual({
            recipes: [{ id, name: 'Hríbová polievka', description: 'Z čerstvých hríbov.' }],
            total: 1
        });
    });

    it('shows nothing when there are no Recipes', async () => {
        expect(await recipesService.search(DEFAULT_RECIPE_SEARCH)).toEqual({ recipes: [], total: 0 });
    });

    describe('text', () => {
        async function addThree(fixture: Fixture) {
            await add(fixture, { name: 'Cesnaková polievka', categoryId: fixture.soups.id });
            await add(fixture, { name: 'Bábovka', description: 'Mramorová, s kakaom.', categoryId: fixture.desserts.id });
            await add(fixture, {
                name: 'Kapustnica',
                categoryId: fixture.soups.id,
                sections: ingredients(fixture.gram.id, 'kyslá kapustá', 'údená klobása')
            });
        }

        it.each([
            ['the name', 'polievka', ['Cesnaková polievka']],
            ['the short description', 'kakao', ['Bábovka']],
            ['an Ingredient name', 'klobása', ['Kapustnica']],
            ['the middle of a word', 'nesk', []],
            ['the middle of a word', 'snak', ['Cesnaková polievka']]
        ])('finds a match inside %s (%s)', async (_, q, expected) => {
            await addThree(await setUp());
            expect(await names({ q })).toEqual(expected);
        });

        it.each([
            ['letter case', 'CESNAK', ['Cesnaková polievka']],
            ['letter case', 'cesnak', ['Cesnaková polievka']],
            ['accents in the search', 'kapustá', ['Kapustnica']],
            ['accents in the Recipe', 'kapusta', ['Kapustnica']],
            ['accents in the Recipe', 'udena KLOBASA', ['Kapustnica']],
            ['accents in the description', 'mramorova', ['Bábovka']],
            ['accents in the name', 'BABOVKA', ['Bábovka']]
        ])('ignores %s (%s)', async (_, q, expected) => {
            await addThree(await setUp());
            expect(await names({ q })).toEqual(expected);
        });

        it.each(['%', '_', '\\', 'kapust_'])('matches %s literally, not as a wildcard', async (q) => {
            await addThree(await setUp());
            expect(await names({ q })).toEqual([]);
        });

        it('lists a Recipe once when several of its Ingredients match', async () => {
            const fixture = await setUp();
            await add(fixture, {
                name: 'Guláš',
                categoryId: fixture.soups.id,
                sections: ingredients(fixture.gram.id, 'cibuľa', 'cibuľka')
            });

            expect(await recipesService.search({ ...DEFAULT_RECIPE_SEARCH, q: 'cibu' })).toMatchObject({ total: 1 });
            expect(await names({ q: 'cibu' })).toEqual(['Guláš']);
        });
    });

    describe('filters', () => {
        async function addThree(fixture: Fixture) {
            const { soups, desserts, mushrooms, meatless, quick } = fixture;
            await add(fixture, { name: 'Hríbová polievka', categoryId: soups.id, tagIds: [mushrooms.id, meatless.id] });
            await add(fixture, { name: 'Šampiňónová polievka', categoryId: soups.id, tagIds: [mushrooms.id, meatless.id, quick.id] });
            await add(fixture, { name: 'Hubový koláč', categoryId: desserts.id, tagIds: [mushrooms.id] });
        }

        it('shows only Recipes of one Category', async () => {
            const fixture = await setUp();
            await addThree(fixture);

            expect(await names({ category: fixture.desserts.id })).toEqual(['Hubový koláč']);
        });

        it('shows nothing for a Category that does not exist', async () => {
            const fixture = await setUp();
            await addThree(fixture);

            expect(await names({ category: MISSING_ID })).toEqual([]);
        });

        it.each([
            ['one Tag', ['mushrooms'], ['Hubový koláč', 'Šampiňónová polievka', 'Hríbová polievka']],
            ['two Tags', ['mushrooms', 'meatless'], ['Šampiňónová polievka', 'Hríbová polievka']],
            ['three Tags', ['mushrooms', 'meatless', 'quick'], ['Šampiňónová polievka']],
            ['a Tag none has with one all have', ['quick', 'mushrooms'], ['Šampiňónová polievka']]
        ] as const)('shows only Recipes with all of %s', async (_, tags, expected) => {
            const fixture = await setUp();
            await addThree(fixture);

            expect(await names({ tags: tags.map((tag) => fixture[tag].id) })).toEqual(expected);
        });

        it('shows nothing for a Tag that does not exist', async () => {
            const fixture = await setUp();
            await addThree(fixture);

            expect(await names({ tags: [fixture.mushrooms.id, MISSING_ID] })).toEqual([]);
        });

        it('combines the text, the Category and the Tags', async () => {
            const fixture = await setUp();
            await addThree(fixture);

            expect(await names({ q: 'polievka', category: fixture.soups.id, tags: [fixture.quick.id] })).toEqual(['Šampiňónová polievka']);
            expect(await names({ q: 'koláč', category: fixture.soups.id })).toEqual([]);
        });
    });

    describe('sort', () => {
        /** Added in the order Chlieb, Cesnaková, Čokoládová, Hrachová; changed in the order Hrachová, Chlieb, Čokoládová, Cesnaková. */
        async function addFour(fixture: Fixture) {
            const categoryId = fixture.soups.id;
            await add(fixture, { name: 'Chlieb', categoryId }, '2026-12-01T10:00:00', '2026-12-11T10:00:00');
            await add(fixture, { name: 'Cesnaková polievka', categoryId }, '2026-12-02T10:00:00', '2026-12-13T10:00:00');
            await add(fixture, { name: 'Čokoládová torta', categoryId }, '2026-12-03T10:00:00', '2026-12-12T10:00:00');
            await add(fixture, { name: 'Hrachová polievka', categoryId }, '2026-12-04T10:00:00', '2026-12-10T10:00:00');
        }

        it.each([
            ['name', 'asc', ['Cesnaková polievka', 'Čokoládová torta', 'Hrachová polievka', 'Chlieb']],
            ['name', 'desc', ['Chlieb', 'Hrachová polievka', 'Čokoládová torta', 'Cesnaková polievka']],
            ['created', 'asc', ['Chlieb', 'Cesnaková polievka', 'Čokoládová torta', 'Hrachová polievka']],
            ['created', 'desc', ['Hrachová polievka', 'Čokoládová torta', 'Cesnaková polievka', 'Chlieb']],
            ['updated', 'asc', ['Hrachová polievka', 'Chlieb', 'Čokoládová torta', 'Cesnaková polievka']],
            ['updated', 'desc', ['Cesnaková polievka', 'Čokoládová torta', 'Chlieb', 'Hrachová polievka']]
        ] as const)('sorts by %s, %s', async (sort, order, expected) => {
            await addFour(await setUp());
            expect(await names({ sort, order })).toEqual(expected);
        });

        it('sorts by the changed time, newest first, by default', async () => {
            await addFour(await setUp());
            expect(await names()).toEqual(['Cesnaková polievka', 'Čokoládová torta', 'Chlieb', 'Hrachová polievka']);
        });

        it.each([
            ['name', 'asc'],
            ['name', 'desc'],
            ['created', 'asc'],
            ['updated', 'desc']
        ] as const)('breaks ties by id when sorting by %s, %s', async (sort, order) => {
            const fixture = await setUp();
            const ids: string[] = [];
            for (let i = 0; i < 3; i++) {
                ids.push(await add(fixture, { name: 'Guláš', categoryId: fixture.soups.id }));
            }
            const sorted = order === 'asc' ? [...ids].sort() : [...ids].sort().reverse();

            const { recipes } = await recipesService.search({ ...DEFAULT_RECIPE_SEARCH, sort, order });
            expect(recipes.map((recipe) => recipe.id)).toEqual(sorted);
        });
    });

    describe('pages', () => {
        /** Adds `count` Recipes named Recept 001, Recept 002…, and returns their names in order. */
        async function addMany(count: number) {
            const fixture = await setUp();
            const added: string[] = [];
            for (let i = 1; i <= count; i++) {
                const name = `Recept ${String(i).padStart(3, '0')}`;
                await add(fixture, { name, categoryId: fixture.soups.id });
                added.push(name);
            }
            return added;
        }

        it(`shows ${RECIPES_PAGE_SIZE} Recipes a page, without gaps or repeats`, async () => {
            const added = await addMany(RECIPES_PAGE_SIZE * 2 + 1);
            const byName = { sort: 'name', order: 'asc' } as const;

            expect(await names({ ...byName, page: 1 })).toEqual(added.slice(0, RECIPES_PAGE_SIZE));
            expect(await names({ ...byName, page: 2 })).toEqual(added.slice(RECIPES_PAGE_SIZE, RECIPES_PAGE_SIZE * 2));
            expect(await names({ ...byName, page: 3 })).toEqual(added.slice(RECIPES_PAGE_SIZE * 2));
            expect(await recipesService.search({ ...DEFAULT_RECIPE_SEARCH, page: 3 })).toMatchObject({ total: RECIPES_PAGE_SIZE * 2 + 1 });
        });

        it('shows nothing past the last page, but still counts the matches', async () => {
            await addMany(2);

            expect(await recipesService.search({ ...DEFAULT_RECIPE_SEARCH, page: 2 })).toEqual({ recipes: [], total: 2 });
        });

        it('counts only the matches', async () => {
            await addMany(RECIPES_PAGE_SIZE + 5);

            expect(await recipesService.search({ ...DEFAULT_RECIPE_SEARCH, q: 'Recept 00' })).toMatchObject({ total: 9 });
        });
    });
});
