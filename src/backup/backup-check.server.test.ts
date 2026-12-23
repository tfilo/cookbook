import { describe, expect, it } from 'vitest';
import { checkReferences, checkShape } from './backup-check.server';
import type { Backup, BackupProblem } from './backup.types';

const SOUP_ID = '0197c0a1-0000-7000-8000-000000000001';
const BREAD_ID = '0197c0a1-0000-7000-8000-000000000002';
const COVER = 'pictures/cover.webp';

/** A valid Backup: a soup with everything a Recipe can have, and a bread it refers to. */
function validBackup() {
    const people = {
        author: 'jana@example.com',
        createdAt: '2024-03-01T14:05:00',
        editor: 'jana@example.com',
        updatedAt: '2024-03-02T09:00:00'
    };
    return {
        format: 'cookbook-backup',
        version: 1,
        categories: ['Polievky', 'Pečivo'],
        tags: ['Exotika', 'Huby'],
        unitGroups: [
            { name: 'Hmotnosť', units: [{ name: 'Gram', abbreviation: 'g', requiresQuantity: true }] },
            { name: 'Ostatné', units: [{ name: 'Štipka', abbreviation: 'št.', requiresQuantity: false }] }
        ],
        recipes: [
            {
                id: SOUP_ID,
                name: 'Vývar',
                description: 'Nedeľný obed',
                servings: 4,
                category: 'Polievky',
                tags: ['Exotika'],
                sources: ['Babka'],
                sections: [
                    { name: 'Mäso', ingredients: [{ name: 'Kura', unit: 'Gram', quantity: '500' }], method: 'Varíme.' },
                    { name: null, ingredients: [], method: 'Podávame.' }
                ],
                pictures: [COVER],
                relatedRecipes: [BREAD_ID],
                ...people
            },
            {
                id: BREAD_ID,
                name: 'Chlieb',
                description: null,
                servings: null,
                category: 'Pečivo',
                tags: [],
                sources: [],
                sections: [],
                pictures: [],
                relatedRecipes: [],
                ...people
            }
        ]
    };
}

/** The valid Backup with `value` in place of what is at `path`, or without it when `value` is undefined. */
function withValue(path: string, value: unknown): unknown {
    const backup: unknown = validBackup();
    const keys = path.split('.');
    const last = keys.pop()!;
    const parent = keys.reduce((node, key) => (node as Record<string, unknown>)[key], backup) as Record<string, unknown>;
    if (value === undefined) {
        delete parent[last];
    } else {
        parent[last] = value;
    }
    return JSON.parse(JSON.stringify(backup));
}

/** The files of a ZIP with these pictures. */
function zipWith(pictures: string[], repeated: string[] = []) {
    return { has: (name: string) => pictures.includes(name), pictures, repeated: new Set(repeated) };
}

function shapeProblems(cookbook: unknown): BackupProblem[] {
    const checked = checkShape(cookbook);
    return 'problems' in checked ? checked.problems : [];
}

function referenceProblems(cookbook: unknown, zip = zipWith([COVER])): BackupProblem[] {
    const checked = checkShape(cookbook);
    expect(checked).toHaveProperty('backup');
    return checkReferences((checked as { backup: Backup }).backup, zip);
}

const SECTION = 'recipes.0.sections.0';
const INGREDIENT = `${SECTION}.ingredients.0`;
const filler = (length: number) => 'x'.repeat(length);

describe('checkShape', () => {
    it('accepts a valid Backup unchanged', () => {
        expect(checkShape(validBackup())).toEqual({ backup: validBackup() });
    });

    it.each([
        ['categories.0', filler(50)],
        ['tags.0', 'x'],
        ['unitGroups.0.name', filler(50)],
        ['unitGroups.0.units', []],
        ['unitGroups.0.units.0.abbreviation', filler(20)],
        ['recipes', []],
        ['recipes.0.name', filler(100)],
        ['recipes.0.description', filler(160)],
        ['recipes.0.servings', 1],
        ['recipes.0.servings', 100],
        ['recipes.0.sources', Array(20).fill(filler(500))],
        ['recipes.0.sections', Array(20).fill({ name: null, ingredients: [], method: 'x' })],
        [`${SECTION}.name`, filler(100)],
        [`${SECTION}.method`, filler(10_000)],
        [`${SECTION}.ingredients`, Array(50).fill({ name: 'x', unit: 'Gram', quantity: null })],
        [`${INGREDIENT}.name`, filler(100)],
        [`${INGREDIENT}.quantity`, null],
        [`${INGREDIENT}.quantity`, '0.01'],
        [`${INGREDIENT}.quantity`, '99999.99'],
        [`${INGREDIENT}.quantity`, '0.5'],
        ['recipes.0.pictures', Array.from({ length: 20 }, (_, index) => `pictures/IMG_${index}-a.JPG`)],
        ['recipes.0.relatedRecipes', Array(10).fill(BREAD_ID)],
        ['recipes.0.createdAt', '2024-02-29T23:59:59'],
        ['recipes.0.createdAt', '1900-01-01T00:00:00'],
        ['recipes.0.updatedAt', '2100-12-31T23:59:59'],
        // Characters are Unicode code points, not UTF-16 code units.
        ['categories.0', '🍲'.repeat(50)]
    ])('accepts %s at its limit', (path, value) => {
        expect(shapeProblems(withValue(path, value))).toEqual([]);
    });

    it('removes the spaces around names, but keeps a Method as it is', () => {
        const checked = checkShape(withValue('recipes.0.name', '  Vývar '));
        expect(checked).toMatchObject({ backup: { recipes: [{ name: 'Vývar' }, {}] } });
        const method = checkShape(withValue(`${SECTION}.method`, '  Varíme.\n\n Hotovo. '));
        expect(method).toMatchObject({ backup: { recipes: [{ sections: [{ method: '  Varíme.\n\n Hotovo. ' }, {}] }, {}] } });
    });

    it.each([
        ['format', 'cookbook'],
        ['format', null],
        ['version', 2],
        ['version', '1'],
        ['version', 0],
        ['categories', {}],
        ['categories.0', ''],
        ['categories.0', '   '],
        ['categories.0', filler(51)],
        ['categories.0', '🍲'.repeat(51)],
        ['categories.0', 5],
        ['categories.0', null],
        ['tags.0', filler(51)],
        ['unitGroups.0', 'Hmotnosť'],
        ['unitGroups.0.name', ''],
        ['unitGroups.0.units.0.name', filler(51)],
        ['unitGroups.0.units.0.abbreviation', filler(21)],
        ['unitGroups.0.units.0.abbreviation', ' '],
        ['unitGroups.0.units.0.requiresQuantity', 'true'],
        ['unitGroups.0.units.0.requiresQuantity', 1],
        ['recipes', null],
        ['recipes.0', []],
        ['recipes.0.id', 'abc'],
        ['recipes.0.id', `${SOUP_ID}0`],
        ['recipes.0.id', 1],
        ['recipes.0.name', ' '],
        ['recipes.0.name', filler(101)],
        ['recipes.0.name', 'a\u0000b'],
        ['recipes.0.description', filler(161)],
        ['recipes.0.servings', 0],
        ['recipes.0.servings', 101],
        ['recipes.0.servings', 1.5],
        ['recipes.0.servings', '4'],
        ['recipes.0.category', null],
        ['recipes.0.tags', null],
        ['recipes.0.sources', Array(21).fill('x')],
        ['recipes.0.sources.0', ''],
        ['recipes.0.sources.0', filler(501)],
        ['recipes.0.sections', Array(21).fill({ name: null, ingredients: [], method: 'x' })],
        [`${SECTION}.name`, filler(101)],
        [`${SECTION}.method`, filler(10_001)],
        [`${SECTION}.method`, 'a\u0000b'],
        [`${SECTION}.ingredients`, Array(51).fill({ name: 'x', unit: 'Gram', quantity: null })],
        [`${INGREDIENT}.name`, ''],
        [`${INGREDIENT}.name`, filler(101)],
        [`${INGREDIENT}.unit`, null],
        ...['', '0', '0.00', '0.001', '100000', '99999.991', '1,5', '1.', '.5', '-1', '+1', '1e3', ' 1', '1 ', '0x10', 'NaN', 5].map(
            (quantity): [string, unknown] => [`${INGREDIENT}.quantity`, quantity]
        ),
        ['recipes.0.pictures', Array.from({ length: 21 }, (_, index) => `pictures/${index}.webp`)],
        ...[
            '',
            'cover.webp',
            'pictures/',
            'pictures/a/b.webp',
            '../cover.webp',
            'pictures/../cover.webp',
            '/pictures/a.webp',
            'pictures\\a.webp',
            'pictures/á.webp',
            'pictures/a b.webp',
            'Pictures/a.webp',
            'pictures/a.webp\n',
            null
        ].map((path): [string, unknown] => ['recipes.0.pictures.0', path]),
        ['recipes.0.relatedRecipes', Array(11).fill(BREAD_ID)],
        ['recipes.0.relatedRecipes.0', 'Chlieb'],
        ['recipes.0.author', null],
        ['recipes.0.author', 'jana'],
        ['recipes.0.editor', `${filler(250)}@example.com`],
        ...[
            '2024-02-30T10:00:00',
            '2023-02-29T10:00:00',
            '2024-13-01T10:00:00',
            '2024-00-10T10:00:00',
            '2024-01-01T25:00:00',
            '2024-01-01T24:00:00',
            '2024-01-01T10:60:00',
            '2024-01-01T10:00:60',
            '2024-01-01',
            '2024-01-01 10:00:00',
            '2024-01-01T10:00',
            '2024-01-01T10:00:00Z',
            '2024-01-01T10:00:00.000',
            '2024-1-1T10:00:00',
            '1899-12-31T23:59:59',
            '2101-01-01T00:00:00',
            '',
            1704103200
        ].map((time): [string, unknown] => ['recipes.0.createdAt', time]),
        ['recipes.0.updatedAt', '2024-02-30T10:00:00']
    ])('refuses %s with the value %j, once', (path, value) => {
        const problems = shapeProblems(withValue(path, value));

        expect(problems).toHaveLength(1);
        expect(problems[0].place).not.toBe('');
        // An untranslated message would be its key.
        expect(problems[0].message).not.toMatch(/^(backup|validation|recipes)\./);
    });

    it.each([
        'format',
        'version',
        'categories',
        'tags',
        'unitGroups',
        'recipes',
        'unitGroups.0.name',
        'unitGroups.0.units',
        'unitGroups.0.units.0.name',
        'unitGroups.0.units.0.abbreviation',
        'unitGroups.0.units.0.requiresQuantity',
        ...Object.keys(validBackup().recipes[0]).map((field) => `recipes.0.${field}`),
        `${SECTION}.name`,
        `${SECTION}.ingredients`,
        `${SECTION}.method`,
        `${INGREDIENT}.name`,
        `${INGREDIENT}.unit`,
        `${INGREDIENT}.quantity`
    ])('refuses a missing %s', (path) => {
        expect(shapeProblems(withValue(path, undefined))).toEqual([
            { place: expect.stringMatching(new RegExp(`${path.split('.').at(-1)}$`)), message: 'Toto pole chýba.' }
        ]);
    });

    it.each(['extra', 'unitGroups.0.extra', 'unitGroups.0.units.0.extra', 'recipes.0.extra', `${SECTION}.extra`, `${INGREDIENT}.extra`])(
        'refuses the unknown field %s',
        (path) => {
            expect(shapeProblems(withValue(path, 1))).toEqual([{ place: expect.stringMatching(/extra$/), message: 'Neznáme pole.' }]);
        }
    );

    it.each([null, [], 'cookbook', 5])('refuses %j instead of an object', (cookbook) => {
        expect(shapeProblems(cookbook)).toEqual([{ place: 'cookbook.json', message: 'Očakáva sa objekt.' }]);
    });

    it.each([
        ['recipes.0.sources', [...Array(20).fill('x'), ''], 'Zdroj 21'],
        ['recipes.0.sections', [...Array(20).fill({ name: null, ingredients: [], method: 'x' }), 5], 'Sekcia 21'],
        [`${SECTION}.ingredients`, [...Array(50).fill({ name: 'x', unit: 'Gram', quantity: null }), 5], 'Surovina 51'],
        ['recipes.0.pictures', [...Array(20).fill(COVER), 'x'], 'Obrázok 21 (x)'],
        ['recipes.0.relatedRecipes', [...Array(10).fill(BREAD_ID), 'x'], 'Súvisiaci recept 11 (x)']
    ])('lists a wrong item of %s even when the list is too long', (path, value, item) => {
        const places = shapeProblems(withValue(path, value)).map(({ place }) => place);

        expect(places).toHaveLength(2);
        expect(places.some((place) => place.endsWith(item))).toBe(true);
    });

    it.each([null, ' \n'])('lists a Section with no Ingredients and the Method %j along with other problems', (method) => {
        const backup = withValue(SECTION, { name: 'Prázdna', ingredients: [], method, extra: 1 });

        expect(shapeProblems(backup)).toEqual([
            { place: 'Recept 1 (Vývar) › Sekcia 1 (Prázdna) › extra', message: 'Neznáme pole.' },
            { place: 'Recept 1 (Vývar) › Sekcia 1 (Prázdna)', message: 'Sekcia musí mať aspoň jednu surovinu alebo postup.' }
        ]);
    });

    it('accepts a UUID of any version', () => {
        expect(shapeProblems(withValue('recipes.0.id', '00000000-0000-0000-0000-000000000001'))).toEqual([]);
    });

    it('says where each problem is, all at once', () => {
        const backup = validBackup() as {
            recipes: { name: string; servings: unknown; sections: { ingredients: { quantity: unknown }[] }[] }[];
        };
        backup.recipes[0].sections[0].ingredients[0].quantity = '1,5';
        backup.recipes[0].servings = 0;
        backup.recipes[1].name = '';

        expect(shapeProblems(backup)).toEqual([
            { place: 'Recept 1 (Vývar) › servings', message: 'Počet porcií musí byť celé číslo od 1 do 100.' },
            {
                place: 'Recept 1 (Vývar) › Sekcia 1 (Mäso) › Surovina 1 (Kura) › quantity',
                message: 'Množstvo musí byť text s číslom od 0.01 do 99999.99, s bodkou a najviac dvomi desatinnými miestami.'
            },
            { place: 'Recept 2 › name', message: 'Toto pole je povinné.' }
        ]);
    });
});

describe('checkReferences', () => {
    it('finds nothing wrong with a valid Backup', () => {
        expect(referenceProblems(validBackup())).toEqual([]);
    });

    it('compares names regardless of letter case, and ids too', () => {
        const backup = validBackup();
        backup.recipes[0].category = 'POLIEVKY';
        backup.recipes[0].tags = ['exotika'];
        backup.recipes[0].sections[0].ingredients[0].unit = 'gRAM';
        backup.recipes[0].relatedRecipes = [BREAD_ID.toUpperCase()];

        expect(referenceProblems(backup)).toEqual([]);
    });

    it.each([
        ['categories.1', 'POLIEVKY', 'Kategória 2 (POLIEVKY)'],
        ['tags.1', 'exotika', 'Značka 2 (exotika)'],
        ['unitGroups.1.name', 'hmotnosť', 'Kategória jednotiek 2 (hmotnosť)'],
        ['unitGroups.1.units.0.name', 'gram', 'Kategória jednotiek 2 (Ostatné) › Jednotka 1 (gram)'],
        ['recipes.1.id', SOUP_ID.toUpperCase(), 'Recept 2 (Chlieb) › id'],
        ['recipes.0.category', 'Dezerty', 'Recept 1 (Vývar) › category'],
        ['recipes.0.tags', ['Vegánske'], 'Recept 1 (Vývar) › Značka 1 (Vegánske)'],
        ['recipes.0.tags', ['Exotika', 'EXOTIKA'], 'Recept 1 (Vývar) › Značka 2 (EXOTIKA)'],
        [`${INGREDIENT}.unit`, 'Liter', 'Recept 1 (Vývar) › Sekcia 1 (Mäso) › Surovina 1 (Kura) › unit'],
        ['recipes.0.relatedRecipes', [SOUP_ID], `Recept 1 (Vývar) › Súvisiaci recept 1 (${SOUP_ID})`],
        ['recipes.0.relatedRecipes', [BREAD_ID, BREAD_ID], `Recept 1 (Vývar) › Súvisiaci recept 2 (${BREAD_ID})`],
        ['recipes.0.pictures', [COVER, COVER], `Recept 1 (Vývar) › Obrázok 2 (${COVER})`],
        ['recipes.1.pictures', [COVER], `Recept 2 (Chlieb) › Obrázok 1 (${COVER})`],
        ['recipes.1.pictures', ['pictures/Cover.webp'], 'Recept 2 (Chlieb) › Obrázok 1 (pictures/Cover.webp)']
    ])('refuses %s with the value %j', (path, value, place) => {
        const problems = referenceProblems(withValue(path, value));

        expect(problems.map((problem) => problem.place)).toContain(place);
        problems.forEach(({ message }) => expect(message).not.toMatch(/^backup\./));
    });

    it('refuses a related Recipe that is not in the file', () => {
        const missing = '0197c0a1-0000-7000-8000-00000000000f';
        expect(referenceProblems(withValue('recipes.0.relatedRecipes', [missing]))).toEqual([
            { place: `Recept 1 (Vývar) › Súvisiaci recept 1 (${missing})`, message: 'Recept s týmto id v súbore nie je.' }
        ]);
    });

    it('refuses a picture no Recipe names and one the ZIP holds twice', () => {
        expect(referenceProblems(validBackup(), zipWith([COVER, 'pictures/a/b.webp'], [COVER]))).toEqual([
            { place: 'pictures/a/b.webp', message: 'Tento súbor nepatrí žiadnemu receptu.' },
            { place: COVER, message: 'Tento súbor je v ZIP viackrát.' }
        ]);
    });
});
