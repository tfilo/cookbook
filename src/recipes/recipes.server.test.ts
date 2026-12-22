import { describe, expect, it } from 'vitest';
import { expectOneSucceeded, raceForRecipe } from '../../test/race';
import { createTestUser } from '../../test/test-user';
import { categoriesService } from '../categories/categories.server';
import { Role } from '../generated/prisma/client';
import { tagsService } from '../tags/tags.server';
import { UnitErrorCode } from '../units/units.errors';
import { unitGroupsService, unitsService } from '../units/units.server';
import { RecipeErrorCode } from './recipes.errors';
import { DEFAULT_RECIPE_SEARCH } from './recipe-search.schema';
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

/** The cards on the first page of Recepty, with no search or filter. */
async function listed() {
    return (await recipesService.search(DEFAULT_RECIPE_SEARCH)).recipes;
}

/** A Recipe with only what is required. */
function minimal(categoryId: string, name = 'Guláš'): RecipeInput {
    return { name, description: null, servings: null, categoryId, tagIds: [], sources: [], sections: [], pictureIds: [], relatedIds: [] };
}

/** A Section with only Ingredients, each as [name, Unit id, quantity]. */
function section(name: string | null, ingredients: [string, string, string | null][]): RecipeInput['sections'][number] {
    return { name, method: null, ingredients: ingredients.map(([name, unitId, quantity]) => ({ name, unitId, quantity })) };
}

describe('create and get', () => {
    it.each([Role.CREATOR, Role.ADMIN])('a %s adds a Recipe, with them as Author and Editor', async (role) => {
        const { soups, mushrooms, meatless } = await setUp();
        const author = await createTestUser('peter', NOW, { role });

        const { id } = await recipesService.create(
            author,
            {
                name: 'Hríbová polievka',
                description: 'Z čerstvých hríbov.',
                servings: 4,
                categoryId: soups.id,
                tagIds: [mushrooms.id, meatless.id],
                sources: ['https://example.com/hribova', 'babka Mária'],
                sections: [],
                pictureIds: [],
                relatedIds: []
            },
            NOW
        );

        expect(await recipesService.get(id)).toEqual({
            id,
            name: 'Hríbová polievka',
            servings: 4,
            sections: [],
            pictures: [],
            sources: ['https://example.com/hribova', 'babka Mária'],
            authorId: author.id,
            author: 'peter',
            createdAt: NOW,
            editor: 'peter',
            updatedAt: NOW,
            related: []
        });
    });

    it('opens a Recipe with nothing optional', async () => {
        const { admin, soups } = await setUp();

        const { id } = await recipesService.create(admin, minimal(soups.id), NOW);

        expect(await recipesService.get(id)).toMatchObject({ name: 'Guláš', servings: null, sections: [], sources: [] });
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

    it('saves Sections without a name, and opens them in the form with an empty name', async () => {
        const { admin, soups, gram, pinch } = await setUp();
        const sections = [section(null, [['múka', gram.id, '1']]), section(null, [['soľ', pinch.id, null]])];

        const { id } = await recipesService.create(admin, { ...minimal(soups.id), sections }, NOW);

        expect((await recipesService.get(id)).sections.map((saved) => saved.name)).toEqual([null, null]);
        expect((await recipesService.forEdit(admin, id)).sections.map((opened) => opened.name)).toEqual(['', '']);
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
        expect(await listed()).toEqual([]);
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
        expect(await listed()).toEqual([]);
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
        expect(await listed()).toEqual([]);
    });

    it('refuses a Category deleted meanwhile and adds nothing', async () => {
        const { admin } = await setUp();

        await expect(recipesService.create(admin, minimal(MISSING_ID), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.CATEGORY_NOT_FOUND
        });
        expect(await listed()).toEqual([]);
    });

    it('refuses an acting User deleted meanwhile like one without a session, and adds nothing', async () => {
        const { admin, soups } = await setUp();
        const gone = { ...admin, id: MISSING_ID };

        await expect(recipesService.create(gone, minimal(soups.id), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.UNAUTHENTICATED
        });
        expect(await listed()).toEqual([]);
    });

    it('refuses a Tag deleted meanwhile and adds nothing', async () => {
        const { admin, soups, mushrooms } = await setUp();

        await expect(
            recipesService.create(admin, { ...minimal(soups.id), tagIds: [mushrooms.id, MISSING_ID], sources: ['babka'] }, NOW)
        ).rejects.toMatchObject({ code: RecipeErrorCode.TAG_NOT_FOUND });
        expect(await listed()).toEqual([]);
    });

    it('refuses to open a Recipe that does not exist', async () => {
        await expect(recipesService.get(MISSING_ID)).rejects.toMatchObject({ code: RecipeErrorCode.NOT_FOUND });
    });
});

describe('search with no search text or filter', () => {
    it('lists every Recipe as a card, the last changed first', async () => {
        const { admin, soups, desserts } = await setUp();
        const creator = await createTestUser('peter', NOW, { role: Role.CREATOR });
        const soup = await recipesService.create(
            creator,
            { ...minimal(soups.id, 'Hríbová polievka'), description: 'Z čerstvých hríbov.' },
            NOW
        );
        const cake = await recipesService.create(admin, minimal(desserts.id, 'Bábovka'), LATER);

        expect(await listed()).toEqual([
            { id: cake.id, name: 'Bábovka', description: null, coverId: null, authorId: admin.id },
            { id: soup.id, name: 'Hríbová polievka', description: 'Z čerstvých hríbov.', coverId: null, authorId: creator.id }
        ]);
    });

    it('lists nothing when there are no Recipes', async () => {
        expect(await listed()).toEqual([]);
    });
});

describe('filterOptions', () => {
    it('gives any User every Category and Tag to filter Recepty by, sorted the Slovak way', async () => {
        const { soups, desserts, mushrooms, meatless } = await setUp();

        expect(await recipesService.filterOptions()).toEqual({ categories: [desserts, soups], tags: [meatless, mushrooms] });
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
        expect((await listed()).map((recipe) => recipe.id)).toEqual([id]);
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

        expect((await listed()).map((recipe) => recipe.id)).toEqual([id]);
        expect(await tagsService.countRecipes(admin, meatless.id)).toBe(1);
    });
});

describe('update', () => {
    it('replaces the whole Recipe, sets the Editor and the changed time, and keeps the Author and the added time', async () => {
        const { admin, soups, desserts, mushrooms, meatless, gram, pinch } = await setUp();
        const author = await createTestUser('peter', NOW, { role: Role.CREATOR });
        const { id } = await recipesService.create(
            author,
            {
                name: 'Hríbová polievka',
                description: 'Z hríbov.',
                servings: 4,
                categoryId: soups.id,
                tagIds: [mushrooms.id],
                sources: ['babka', 'kniha'],
                sections: [section('Polievka', [['hríby', gram.id, '250']]), section('Zápražka', [['múka', gram.id, '1']])],
                pictureIds: [],
                relatedIds: []
            },
            NOW
        );

        await recipesService.update(
            admin,
            id,
            {
                name: 'Hubová polievka',
                description: null,
                servings: null,
                categoryId: desserts.id,
                tagIds: [meatless.id],
                sources: ['https://example.com'],
                sections: [section('Všetko', [['soľ', pinch.id, null]])],
                pictureIds: [],
                relatedIds: []
            },
            LATER
        );

        expect(await recipesService.get(id)).toEqual({
            id,
            name: 'Hubová polievka',
            servings: null,
            sections: [{ name: 'Všetko', method: null, ingredients: [{ name: 'soľ', quantity: null, unit: 'št.' }] }],
            pictures: [],
            sources: ['https://example.com'],
            authorId: author.id,
            author: 'peter',
            createdAt: NOW,
            editor: 'jana',
            updatedAt: LATER,
            related: []
        });
        expect(await recipesService.forEdit(admin, id)).toMatchObject({ categoryId: desserts.id, tagIds: [meatless.id] });
    });
});

/** Who acts on Peter's Recipe, by Role and whether they are Peter, its Author, and whether they may change or delete it. */
const ACTORS: [string, Role, boolean, boolean][] = [
    ['an Admin who is its Author', Role.ADMIN, true, true],
    ['an Admin who is not its Author', Role.ADMIN, false, true],
    ['a Creator who is its Author', Role.CREATOR, true, true],
    ['a Creator who is not its Author', Role.CREATOR, false, false],
    ['a Viewer who is its Author', Role.VIEWER, true, false],
    ['a Viewer who is not its Author', Role.VIEWER, false, false]
];

/**
 * A Recipe that Peter added, and the User acting on it with `role`: Peter himself, or Fero. Peter adds it as an Admin
 * when he acts as one, otherwise as a Creator.
 */
async function peterAndActor(role: Role, isAuthor: boolean) {
    const setup = await setUp();
    const peter = await createTestUser('peter', NOW, { role: isAuthor && role === Role.ADMIN ? Role.ADMIN : Role.CREATOR });
    const { id } = await recipesService.create(peter, { ...minimal(setup.soups.id), sources: ['babka'] }, NOW);
    // A Viewer who is its Author added it while they were a Creator: the Role they have now decides.
    const actor = isAuthor ? { ...peter, role } : await createTestUser('fero', NOW, { role });
    return { ...setup, peter, id, actor };
}

describe.each(ACTORS)('%s', (_, role, isAuthor, allowed) => {
    it(allowed ? 'changes it' : 'is refused a change, which changes nothing', async () => {
        const { soups, peter, id, actor } = await peterAndActor(role, isAuthor);
        const change = recipesService.update(actor, id, minimal(soups.id, 'Kapustnica'), LATER);

        if (allowed) {
            await change;
            expect(await recipesService.get(id)).toMatchObject({ name: 'Kapustnica', authorId: peter.id, editor: actor.username });
        } else {
            await expect(change).rejects.toMatchObject({ code: RecipeErrorCode.FORBIDDEN });
            expect(await recipesService.get(id)).toMatchObject({
                name: 'Guláš',
                sources: ['babka'],
                authorId: peter.id,
                editor: 'peter',
                updatedAt: NOW
            });
        }
    });

    it(allowed ? 'opens it in the form' : 'is refused it in the form', async () => {
        const { soups, id, actor } = await peterAndActor(role, isAuthor);
        const opened = recipesService.forEdit(actor, id);

        if (allowed) {
            expect(await opened).toEqual({
                name: 'Guláš',
                description: '',
                servings: '',
                categoryId: soups.id,
                tagIds: [],
                sources: ['babka'],
                sections: [],
                pictureIds: [],
                relatedIds: []
            });
        } else {
            await expect(opened).rejects.toMatchObject({ code: RecipeErrorCode.FORBIDDEN });
        }
    });

    it(allowed ? 'deletes it' : 'is refused a delete, which deletes nothing', async () => {
        const { id, actor } = await peterAndActor(role, isAuthor);
        const deleting = recipesService.remove(actor, id);

        if (allowed) {
            await deleting;
            await expect(recipesService.get(id)).rejects.toMatchObject({ code: RecipeErrorCode.NOT_FOUND });
        } else {
            await expect(deleting).rejects.toMatchObject({ code: RecipeErrorCode.FORBIDDEN });
            expect((await listed()).map((recipe) => recipe.id)).toEqual([id]);
        }
    });
});

describe('changing or deleting a Recipe deleted meanwhile', () => {
    it('refuses to change it, open it in the form or delete it again', async () => {
        const { admin, soups } = await setUp();
        const { id } = await recipesService.create(admin, minimal(soups.id), NOW);
        await recipesService.remove(admin, id);

        await expect(recipesService.update(admin, id, minimal(soups.id), LATER)).rejects.toMatchObject({ code: RecipeErrorCode.NOT_FOUND });
        await expect(recipesService.forEdit(admin, id)).rejects.toMatchObject({ code: RecipeErrorCode.NOT_FOUND });
        await expect(recipesService.remove(admin, id)).rejects.toMatchObject({ code: RecipeErrorCode.NOT_FOUND });
    });

    it.each([false, true])('refuses a change that overlaps a delete (delete last: %s), and leaves it deleted', async (lastFirst) => {
        const { admin, soups, gram } = await setUp();
        const { id } = await recipesService.create(admin, minimal(soups.id), NOW);
        const change = { ...minimal(soups.id, 'Kapustnica'), sections: [section('Mäso', [['bravčové', gram.id, '500']])] };

        const outcomes = await raceForRecipe(
            id,
            [() => recipesService.remove(admin, id), () => recipesService.update(admin, id, change, LATER)],
            { lastFirst }
        );

        if (lastFirst) {
            // The change came first and was then deleted.
            expect(outcomes.every((outcome) => outcome.status === 'fulfilled')).toBe(true);
        } else {
            expectOneSucceeded(outcomes, RecipeErrorCode.NOT_FOUND);
        }
        expect(await listed()).toEqual([]);
    });

    it('refuses one of two overlapping deletes', async () => {
        const { admin, soups } = await setUp();
        const { id } = await recipesService.create(admin, minimal(soups.id), NOW);

        const outcomes = await raceForRecipe(id, [() => recipesService.remove(admin, id), () => recipesService.remove(admin, id)]);

        expectOneSucceeded(outcomes, RecipeErrorCode.NOT_FOUND);
    });
});

describe('saving a Recipe', () => {
    it('lets the last of two overlapping saves win, whole', async () => {
        const { admin, soups, gram, pinch } = await setUp();
        const peter = await createTestUser('peter', NOW, { role: Role.CREATOR });
        const { id } = await recipesService.create(peter, minimal(soups.id), NOW);
        const first = { ...minimal(soups.id, 'Prvý'), sources: ['a', 'b'], sections: [section('A', [['múka', gram.id, '1']])] };
        const last = { ...minimal(soups.id, 'Posledný'), sections: [section('B', [['soľ', pinch.id, null]])] };

        const outcomes = await raceForRecipe(id, [
            () => recipesService.update(peter, id, first, NOW),
            () => recipesService.update(admin, id, last, LATER)
        ]);

        expect(outcomes.map((outcome) => outcome.status)).toEqual(['fulfilled', 'fulfilled']);
        expect(await recipesService.get(id)).toMatchObject({
            name: 'Posledný',
            sources: [],
            sections: [{ name: 'B', ingredients: [{ name: 'soľ' }] }],
            editor: 'jana',
            updatedAt: LATER
        });
    });

    it('changes nothing when refused, such as for an Ingredient without the quantity its Unit requires', async () => {
        const { admin, soups, desserts, mushrooms, gram } = await setUp();
        const before = {
            ...minimal(soups.id),
            tagIds: [mushrooms.id],
            sources: ['babka'],
            sections: [section('Mäso', [['hovädzie', gram.id, '500']])]
        };
        const { id } = await recipesService.create(admin, before, NOW);
        const opened = await recipesService.forEdit(admin, id);

        await expect(
            recipesService.update(
                admin,
                id,
                { ...minimal(desserts.id, 'Bábovka'), sections: [section('Cesto', [['múka', gram.id, null]])] },
                LATER
            )
        ).rejects.toMatchObject({ code: RecipeErrorCode.QUANTITY_REQUIRED, ingredient: { section: 0, ingredient: 0 } });

        expect(await recipesService.forEdit(admin, id)).toEqual(opened);
        expect(await recipesService.get(id)).toMatchObject({ updatedAt: NOW });
    });

    it.each([
        [
            'a Category',
            (ids: { soups: string; tag: string }) => ({ categoryId: MISSING_ID, tagIds: [ids.tag] }),
            RecipeErrorCode.CATEGORY_NOT_FOUND
        ],
        [
            'a Tag',
            (ids: { soups: string; tag: string }) => ({ categoryId: ids.soups, tagIds: [ids.tag, MISSING_ID] }),
            RecipeErrorCode.TAG_NOT_FOUND
        ]
    ])('refuses %s deleted meanwhile, and changes nothing', async (_, choices, code) => {
        const { admin, soups, mushrooms } = await setUp();
        const { id } = await recipesService.create(admin, { ...minimal(soups.id), sources: ['babka'] }, NOW);

        await expect(
            recipesService.update(
                admin,
                id,
                { ...minimal(soups.id, 'Kapustnica'), ...choices({ soups: soups.id, tag: mushrooms.id }) },
                LATER
            )
        ).rejects.toMatchObject({ code });

        expect(await recipesService.get(id)).toMatchObject({ name: 'Guláš', sources: ['babka'], updatedAt: NOW });
    });

    it('refuses an acting User deleted meanwhile like one without a session, and changes nothing', async () => {
        const { admin, soups } = await setUp();
        const { id } = await recipesService.create(admin, minimal(soups.id), NOW);

        await expect(recipesService.update({ ...admin, id: MISSING_ID }, id, minimal(soups.id, 'Kapustnica'), LATER)).rejects.toMatchObject(
            {
                code: RecipeErrorCode.UNAUTHENTICATED
            }
        );
        expect(await recipesService.get(id)).toMatchObject({ name: 'Guláš' });
    });
});
