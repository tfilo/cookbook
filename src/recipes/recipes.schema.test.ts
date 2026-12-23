import { describe, expect, it } from 'vitest';
import {
    recipeFormSchema,
    recipeFormSchemaFor,
    recipeIdSchema,
    recipeIdsSchema,
    recipeUpdateSchema,
    relatedRecipeSearchSchema
} from './recipes.schema';

const CATEGORY_ID = '0193a5e2-7c1d-7000-8000-000000000001';
const TAG_ID = '0193a5e2-7c1d-7000-8000-000000000002';
const OTHER_TAG_ID = '0193a5e2-7c1d-7000-8000-000000000003';
const REQUIRED = 'Toto pole je povinné.';
const NAME_TOO_LONG = 'Názov môže mať najviac 100 znakov.';
const DESCRIPTION_TOO_LONG = 'Krátky popis môže mať najviac 160 znakov.';
const SERVINGS_INVALID = 'Počet porcií musí byť celé číslo od 1 do 100.';
const NO_CATEGORY = 'Vyberte kategóriu.';
const TAG_INVALID = 'Neplatná značka.';
const METHOD_TOO_LONG = 'Postup môže mať najviac 10 000 znakov.';
const TOO_MANY_SOURCES = 'Recept môže mať najviac 20 zdrojov.';
const SOURCE_TOO_LONG = 'Zdroj môže mať najviac 500 znakov.';
const QUANTITY_INVALID = 'Množstvo musí byť číslo od 0,01 do 99 999,99 s najviac dvomi desatinnými miestami.';
const QUANTITY_REQUIRED = 'Táto jednotka vyžaduje množstvo.';
const NO_UNIT = 'Vyberte jednotku.';
const SECTION_EMPTY = 'Pridajte surovinu alebo napíšte postup sekcie.';
const TOO_MANY_SECTIONS = 'Recept môže mať najviac 20 sekcií.';
const TOO_MANY_INGREDIENTS = 'Sekcia môže mať najviac 50 surovín.';
const UNIT_ID = '0193a5e2-7c1d-7000-8000-000000000004';
const OPTIONAL_UNIT_ID = '0193a5e2-7c1d-7000-8000-000000000005';
const PICTURE_ID = '0193a5e2-7c1d-7000-8000-000000000006';
const OTHER_PICTURE_ID = '0193a5e2-7c1d-7000-8000-000000000007';
const PICTURE_INVALID = 'Neplatný obrázok.';
const TOO_MANY_PICTURES = 'Recept môže mať najviac 20 obrázkov.';
const RELATED_ID = '0193a5e2-7c1d-7000-8000-000000000008';
const OTHER_RELATED_ID = '0193a5e2-7c1d-7000-8000-000000000009';
const RELATED_INVALID = 'Neplatný recept.';
const RELATED_DUPLICATE = 'Každý súvisiaci recept môže byť vybraný iba raz.';
const TOO_MANY_RELATED = 'Recept môže mať najviac 10 súvisiacich receptov.';
const PAGE_INVALID = 'Neplatná strana.';
const PAGE_SIZE_INVALID = 'Počet na stranu musí byť celé číslo od 1 do 50.';
const ID_INVALID = 'Neplatný identifikátor.';

/** `count` different Recipe ids. */
const recipeIds = (count: number) =>
    Array.from({ length: count }, (_, index) => `0193a5e2-7c1d-7000-8000-${String(index).padStart(12, '0')}`);

/** An Ingredient as the form holds it. */
const ingredient = (quantity = '250', unitId = UNIT_ID, name = 'múka') => ({ name, unitId, quantity });
/** A Section as the form holds it, with one Ingredient and no Method. */
const section = (change: Record<string, unknown> = {}) => ({ name: 'Cesto', ingredients: [ingredient()], method: '', ...change });

/** What the form holds for a Recipe with nothing optional filled in. */
const EMPTY_FORM = {
    name: 'Guláš',
    description: '',
    servings: '',
    categoryId: CATEGORY_ID,
    tagIds: [],
    sources: [],
    sections: [],
    pictureIds: [],
    relatedIds: []
};

/** The Recipe that EMPTY_FORM saves. */
const MINIMAL = {
    name: 'Guláš',
    description: null,
    servings: null,
    categoryId: CATEGORY_ID,
    tagIds: [],
    sources: [],
    sections: [],
    pictureIds: [],
    relatedIds: []
};

describe('recipeFormSchema', () => {
    it('accepts a Recipe with only a name and a Category, storing the empty fields as none', () => {
        expect(recipeFormSchema.parse(EMPTY_FORM)).toEqual(MINIMAL);
    });

    it('accepts a Recipe with every field filled in, trimming all but the Method', () => {
        const method = '  Cibuľu speníme.\n\n\tPridáme mäso.\n  ';

        expect(
            recipeFormSchema.parse({
                name: '  Guláš ',
                description: ' Hustý a pikantný. ',
                servings: ' 4 ',
                categoryId: CATEGORY_ID,
                tagIds: [TAG_ID, OTHER_TAG_ID],
                sources: ['  https://example.com/gulas ', 'babka Mária'],
                sections: [
                    { name: ' Mäso ', ingredients: [{ name: ' hovädzie ', unitId: UNIT_ID, quantity: ' 0,5 ' }], method },
                    { name: 'Omáčka', ingredients: [], method: 'Zahustíme.' }
                ],
                pictureIds: [PICTURE_ID, OTHER_PICTURE_ID],
                relatedIds: [RELATED_ID]
            })
        ).toEqual({
            name: 'Guláš',
            description: 'Hustý a pikantný.',
            servings: 4,
            categoryId: CATEGORY_ID,
            tagIds: [TAG_ID, OTHER_TAG_ID],
            sources: ['https://example.com/gulas', 'babka Mária'],
            sections: [
                { name: 'Mäso', ingredients: [{ name: 'hovädzie', unitId: UNIT_ID, quantity: '0.5' }], method },
                { name: 'Omáčka', ingredients: [], method: 'Zahustíme.' }
            ],
            pictureIds: [PICTURE_ID, OTHER_PICTURE_ID],
            relatedIds: [RELATED_ID]
        });
    });

    it('keeps each Tag once', () => {
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, tagIds: [TAG_ID, OTHER_TAG_ID, TAG_ID] }).tagIds).toEqual([TAG_ID, OTHER_TAG_ID]);
    });

    it('keeps each Picture once, in the order given', () => {
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, pictureIds: [OTHER_PICTURE_ID, PICTURE_ID, OTHER_PICTURE_ID] }).pictureIds).toEqual([
            OTHER_PICTURE_ID,
            PICTURE_ID
        ]);
    });

    it('accepts 20 Pictures', () => {
        const pictureIds = Array.from({ length: 20 }, (_, index) => `0193a5e2-7c1d-7000-8000-${String(index).padStart(12, '0')}`);
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, pictureIds }).pictureIds).toEqual(pictureIds);
    });

    it('keeps the Related recipes in the order given, up to 10', () => {
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, relatedIds: [OTHER_RELATED_ID, RELATED_ID] }).relatedIds).toEqual([
            OTHER_RELATED_ID,
            RELATED_ID
        ]);
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, relatedIds: recipeIds(10) }).relatedIds).toEqual(recipeIds(10));
    });

    it.each([
        ['the same Related recipe twice', [RELATED_ID, OTHER_RELATED_ID, RELATED_ID], RELATED_DUPLICATE, ['relatedIds']],
        ['11 Related recipes', recipeIds(11), TOO_MANY_RELATED, ['relatedIds']],
        ['a Related recipe that is not an id', ['gulas'], RELATED_INVALID, ['relatedIds', 0]],
        ['an empty Related recipe', [''], RELATED_INVALID, ['relatedIds', 0]],
        ['no list of Related recipes', undefined, REQUIRED, ['relatedIds']]
    ])('refuses %s with a clear message', (_, relatedIds, message, path) => {
        expect(recipeFormSchema.safeParse({ ...EMPTY_FORM, relatedIds }).error?.issues).toMatchObject([{ path, message }]);
    });

    it.each([[' \n\t \n'], ['\n\n']])('stores a Section Method of only whitespace %j as none', (method) => {
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, sections: [section({ method })] }).sections[0]!.method).toBeNull();
    });

    it('accepts the longest values: name 100, description 160, 20 Sources of 500 characters', () => {
        const longest = {
            ...EMPTY_FORM,
            name: ` ${'Š'.repeat(100)} `,
            description: ` ${'č'.repeat(160)} `,
            sources: Array.from({ length: 20 }, () => ` ${'ž'.repeat(500)} `)
        };

        expect(recipeFormSchema.parse(longest)).toEqual({
            ...MINIMAL,
            name: 'Š'.repeat(100),
            description: 'č'.repeat(160),
            sources: Array.from({ length: 20 }, () => 'ž'.repeat(500))
        });
    });

    it('accepts the most and the longest: 20 Sections named with 100 characters, 50 Ingredients of 100, Methods of 10 000', () => {
        const longestIngredient = ingredient('99999,99', UNIT_ID, 'ž'.repeat(100));
        const longest = {
            name: 'Š'.repeat(100),
            ingredients: Array.from({ length: 50 }, () => longestIngredient),
            method: 'a'.repeat(10_000)
        };

        expect(recipeFormSchema.parse({ ...EMPTY_FORM, sections: Array.from({ length: 20 }, () => longest) }).sections).toEqual(
            Array.from({ length: 20 }, () => ({
                ...longest,
                ingredients: Array.from({ length: 50 }, () => ({ ...longestIngredient, quantity: '99999.99' }))
            }))
        );
    });

    it('accepts a Section with only Ingredients, and one with only a Method kept as typed', () => {
        const method = '\n  Miesime.\n\n';

        expect(recipeFormSchema.parse({ ...EMPTY_FORM, sections: [section(), section({ ingredients: [], method })] }).sections).toEqual([
            { name: 'Cesto', ingredients: [{ name: 'múka', unitId: UNIT_ID, quantity: '250' }], method: null },
            { name: 'Cesto', ingredients: [], method }
        ]);
    });

    it.each([
        ['', null],
        [' \t ', null],
        ['  Cesto ', 'Cesto']
    ])('saves the Section name %j as %j', (name, saved) => {
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, sections: [section({ name })] }).sections).toEqual([
            { name: saved, ingredients: [{ name: 'múka', unitId: UNIT_ID, quantity: '250' }], method: null }
        ]);
    });

    it.each([
        ['0,01', '0.01'],
        ['0.01', '0.01'],
        ['0,5', '0.5'],
        ['1.50', '1.50'],
        ['99999,99', '99999.99'],
        [' 3 ', '3'],
        ['', null],
        ['  ', null]
    ])('reads the quantity %j as %j', (quantity, expected) => {
        expect(
            recipeFormSchema.parse({ ...EMPTY_FORM, sections: [section({ ingredients: [ingredient(quantity)] })] }).sections[0]!
                .ingredients[0]!.quantity
        ).toBe(expected);
    });

    it.each([
        ['1', 1],
        ['100', 100],
        ['007', 7]
    ])('accepts Servings %j as %i', (servings, expected) => {
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, servings }).servings).toBe(expected);
    });

    it.each([
        ['an empty name', { name: '' }, ['name'], REQUIRED],
        ['a name of only spaces', { name: '   ' }, ['name'], REQUIRED],
        ['a missing name', { name: undefined }, ['name'], REQUIRED],
        ['a name of 101 characters', { name: 'a'.repeat(101) }, ['name'], NAME_TOO_LONG],
        ['a description of 161 characters', { description: 'a'.repeat(161) }, ['description'], DESCRIPTION_TOO_LONG],
        ['Servings 0', { servings: '0' }, ['servings'], SERVINGS_INVALID],
        ['Servings 101', { servings: '101' }, ['servings'], SERVINGS_INVALID],
        ['Servings 1,5', { servings: '1,5' }, ['servings'], SERVINGS_INVALID],
        ['Servings 1.5', { servings: '1.5' }, ['servings'], SERVINGS_INVALID],
        ['negative Servings', { servings: '-4' }, ['servings'], SERVINGS_INVALID],
        ['Servings in words', { servings: 'štyri' }, ['servings'], SERVINGS_INVALID],
        ['Servings with an exponent', { servings: '1e1' }, ['servings'], SERVINGS_INVALID],
        ['Servings with extra parts', { servings: '4 porcie' }, ['servings'], SERVINGS_INVALID],
        ['no Category chosen', { categoryId: '' }, ['categoryId'], NO_CATEGORY],
        ['a missing Category', { categoryId: undefined }, ['categoryId'], NO_CATEGORY],
        ['a Category id with a missing digit', { categoryId: CATEGORY_ID.slice(0, -1) }, ['categoryId'], NO_CATEGORY],
        ['a Category given by its name', { categoryId: 'Polievky' }, ['categoryId'], NO_CATEGORY],
        ['a Tag id that is not an id', { tagIds: [TAG_ID, 'Huby'] }, ['tagIds', 1], TAG_INVALID],
        ['21 Sources', { sources: Array.from({ length: 21 }, () => 'babka Mária') }, ['sources'], TOO_MANY_SOURCES],
        ['an empty Source', { sources: ['babka Mária', ''] }, ['sources', 1], REQUIRED],
        ['a Source of only spaces', { sources: ['   '] }, ['sources', 0], REQUIRED],
        ['a Source of 501 characters', { sources: ['a'.repeat(501)] }, ['sources', 0], SOURCE_TOO_LONG],
        ['21 Sections', { sections: Array.from({ length: 21 }, () => section()) }, ['sections'], TOO_MANY_SECTIONS],
        ['a Section name of 101 characters', { sections: [section({ name: 'a'.repeat(101) })] }, ['sections', 0, 'name'], NAME_TOO_LONG],
        ['a Section with only a name', { sections: [section({ ingredients: [] })] }, ['sections', 0, 'method'], SECTION_EMPTY],
        ['a Section with nothing', { sections: [section({ name: '', ingredients: [] })] }, ['sections', 0, 'method'], SECTION_EMPTY],
        [
            'a Section with a name and a Method of only whitespace',
            { sections: [section({ ingredients: [], method: ' \n\t\n' })] },
            ['sections', 0, 'method'],
            SECTION_EMPTY
        ],
        [
            'a Section Method of 10 001 characters',
            { sections: [section({ method: 'a'.repeat(10_001) })] },
            ['sections', 0, 'method'],
            METHOD_TOO_LONG
        ],
        [
            '51 Ingredients',
            { sections: [section({ ingredients: Array.from({ length: 51 }, () => ingredient()) })] },
            ['sections', 0, 'ingredients'],
            TOO_MANY_INGREDIENTS
        ],
        [
            'an Ingredient without a name',
            { sections: [section({ ingredients: [ingredient('1', UNIT_ID, ' ')] })] },
            ['sections', 0, 'ingredients', 0, 'name'],
            REQUIRED
        ],
        [
            'an Ingredient name of 101 characters',
            { sections: [section({ ingredients: [ingredient('1', UNIT_ID, 'a'.repeat(101))] })] },
            ['sections', 0, 'ingredients', 0, 'name'],
            NAME_TOO_LONG
        ],
        [
            '21 Pictures',
            { pictureIds: Array.from({ length: 21 }, (_, index) => `0193a5e2-7c1d-7000-8000-${String(index).padStart(12, '0')}`) },
            ['pictureIds'],
            TOO_MANY_PICTURES
        ],
        ['a Picture id that is not an id', { pictureIds: [PICTURE_ID, 'photo.jpg'] }, ['pictureIds', 1], PICTURE_INVALID],
        ['a Picture id with a missing digit', { pictureIds: [PICTURE_ID.slice(0, -1)] }, ['pictureIds', 0], PICTURE_INVALID],
        ['a missing Pictures list', { pictureIds: undefined }, ['pictureIds'], REQUIRED],
        ['Pictures that are not a list', { pictureIds: 'obrázok' }, ['pictureIds'], REQUIRED],
        ['a missing Sections list', { sections: undefined }, ['sections'], REQUIRED],
        ['Sections that are not a list', { sections: 'Cesto' }, ['sections'], REQUIRED],
        ['a missing Section name', { sections: [section({ name: undefined })] }, ['sections', 0, 'name'], REQUIRED],
        ['a missing Section Method', { sections: [section({ method: undefined })] }, ['sections', 0, 'method'], REQUIRED],
        ['a missing Ingredients list', { sections: [section({ ingredients: undefined })] }, ['sections', 0, 'ingredients'], REQUIRED],
        ['Ingredients that are not a list', { sections: [section({ ingredients: 'múka' })] }, ['sections', 0, 'ingredients'], REQUIRED],
        [
            'a missing Ingredient name',
            { sections: [section({ ingredients: [{ unitId: UNIT_ID, quantity: '1' }] })] },
            ['sections', 0, 'ingredients', 0, 'name'],
            REQUIRED
        ],
        [
            'a missing quantity',
            { sections: [section({ ingredients: [{ name: 'múka', unitId: UNIT_ID }] })] },
            ['sections', 0, 'ingredients', 0, 'quantity'],
            REQUIRED
        ],
        [
            'a missing Unit',
            { sections: [section({ ingredients: [{ name: 'múka', quantity: '1' }] })] },
            ['sections', 0, 'ingredients', 0, 'unitId'],
            NO_UNIT
        ],
        [
            'a Unit id with a missing digit',
            { sections: [section({ ingredients: [ingredient('1', UNIT_ID.slice(0, -1))] })] },
            ['sections', 0, 'ingredients', 0, 'unitId'],
            NO_UNIT
        ],
        [
            'a Unit given by its name',
            { sections: [section({ ingredients: [ingredient('1', 'Gram')] })] },
            ['sections', 0, 'ingredients', 0, 'unitId'],
            NO_UNIT
        ],
        [
            'an Ingredient without a Unit',
            { sections: [section({ ingredients: [ingredient('1', '')] })] },
            ['sections', 0, 'ingredients', 0, 'unitId'],
            NO_UNIT
        ]
    ])('rejects %s with a clear message', (_, change, path, message) => {
        expect(recipeFormSchema.safeParse({ ...EMPTY_FORM, ...change }).error?.issues).toMatchObject([{ path, message }]);
    });

    it.each([
        ['three decimals', '0,125'],
        ['zero', '0'],
        ['zero with decimals', '0,00'],
        ['a negative quantity', '-1'],
        ['100 000', '100000'],
        ['a quantity in words', 'pol'],
        ['a fraction', '1/2'],
        ['a range', '2-3'],
        ['an exponent', '1e2'],
        ['a thousands separator', '1 000'],
        ['both a comma and a dot', '1,000.5'],
        ['a decimal mark without decimals', '1,'],
        ['decimals without a whole number', ',5'],
        ['a unit after the number', '250 g']
    ])('rejects %s, %j, under the quantity', (_, quantity) => {
        expect(
            recipeFormSchema.safeParse({ ...EMPTY_FORM, sections: [section({ ingredients: [ingredient(quantity)] })] }).error?.issues
        ).toMatchObject([{ path: ['sections', 0, 'ingredients', 0, 'quantity'], message: QUANTITY_INVALID }]);
    });
});

describe('recipeFormSchemaFor', () => {
    const units = [
        { id: UNIT_ID, requiresQuantity: true },
        { id: OPTIONAL_UNIT_ID, requiresQuantity: false }
    ];

    it('refuses an Ingredient without a quantity when its Unit requires one, under that quantity', () => {
        const sections = [section(), section({ ingredients: [ingredient('1'), ingredient('')] })];

        expect(recipeFormSchemaFor(units).safeParse({ ...EMPTY_FORM, sections }).error?.issues).toMatchObject([
            { path: ['sections', 1, 'ingredients', 1, 'quantity'], message: QUANTITY_REQUIRED }
        ]);
    });

    it('accepts an Ingredient without a quantity when its Unit requires none, and with one either way', () => {
        const sections = [section({ ingredients: [ingredient('', OPTIONAL_UNIT_ID), ingredient('2', OPTIONAL_UNIT_ID), ingredient('1')] })];

        expect(
            recipeFormSchemaFor(units)
                .parse({ ...EMPTY_FORM, sections })
                .sections[0]!.ingredients.map((line) => line.quantity)
        ).toEqual([null, '2', '1']);
    });

    it('leaves an Ingredient whose Unit it does not know to the server', () => {
        const sections = [section({ ingredients: [ingredient('', OPTIONAL_UNIT_ID.replace('5', '9'))] })];

        expect(recipeFormSchemaFor(units).safeParse({ ...EMPTY_FORM, sections }).success).toBe(true);
    });
});

describe('recipeIdSchema', () => {
    it('accepts an id', () => {
        expect(recipeIdSchema.parse({ id: TAG_ID })).toEqual({ id: TAG_ID });
    });

    it.each([[''], ['gulas'], [`${TAG_ID}-1`], [undefined]])('rejects the id %j', (id) => {
        expect(recipeIdSchema.safeParse({ id }).error?.issues).toMatchObject([{ path: ['id'], message: 'Neplatný identifikátor.' }]);
    });
});

describe('recipeIdsSchema', () => {
    it.each([[[]], [[TAG_ID, OTHER_TAG_ID]]])('accepts the ids %j', (ids) => {
        expect(recipeIdsSchema.parse({ ids })).toEqual({ ids });
    });

    it.each([[['']], [['gulas']], [[TAG_ID, `${TAG_ID}-1`]], [[null]], [TAG_ID], [undefined]])('rejects the ids %j', (ids) => {
        expect(recipeIdsSchema.safeParse({ ids }).success).toBe(false);
    });
});

describe('recipeUpdateSchema', () => {
    it('accepts the Recipe to change with its new values, validated like a new one', () => {
        expect(recipeUpdateSchema.parse({ ...EMPTY_FORM, id: TAG_ID })).toEqual({ ...MINIMAL, id: TAG_ID });
    });

    it.each([[''], ['gulas'], [`${TAG_ID}-1`], [undefined]])('rejects the id %j', (id) => {
        expect(recipeUpdateSchema.safeParse({ ...EMPTY_FORM, id }).error?.issues).toMatchObject([
            { path: ['id'], message: 'Neplatný identifikátor.' }
        ]);
    });

    it('rejects new values a new Recipe could not have', () => {
        expect(recipeUpdateSchema.safeParse({ ...EMPTY_FORM, id: TAG_ID, name: ' ' }).error?.issues).toMatchObject([
            { path: ['name'], message: REQUIRED }
        ]);
    });
});

describe('relatedRecipeSearchSchema', () => {
    it('accepts a search text, trimmed, a page from 0, a page size and the Recipe to leave out', () => {
        expect(relatedRecipeSearchSchema.parse({ q: '  zemiaky ', page: 0, pageSize: 10, excludeId: RELATED_ID })).toEqual({
            q: 'zemiaky',
            page: 0,
            pageSize: 10,
            excludeId: RELATED_ID
        });
        expect(relatedRecipeSearchSchema.parse({ q: '', page: 3, pageSize: 50 })).toEqual({ q: '', page: 3, pageSize: 50 });
    });

    it.each([
        ['a search text of 101 characters', { q: 'a'.repeat(101) }, ['q'], 'Hľadaný text môže mať najviac 100 znakov.'],
        ['no search text', { q: undefined }, ['q'], REQUIRED],
        ['a negative page', { page: -1 }, ['page'], PAGE_INVALID],
        ['a page past the last', { page: 10_001 }, ['page'], PAGE_INVALID],
        ['a page with decimals', { page: 1.5 }, ['page'], PAGE_INVALID],
        ['a page in words', { page: 'one' }, ['page'], PAGE_INVALID],
        ['no page', { page: undefined }, ['page'], PAGE_INVALID],
        ['a page size of 0', { pageSize: 0 }, ['pageSize'], PAGE_SIZE_INVALID],
        ['a page size of 51', { pageSize: 51 }, ['pageSize'], PAGE_SIZE_INVALID],
        ['a page size with decimals', { pageSize: 1.5 }, ['pageSize'], PAGE_SIZE_INVALID],
        ['a Recipe to leave out that is not an id', { excludeId: 'gulas' }, ['excludeId'], ID_INVALID],
        ['an empty Recipe to leave out', { excludeId: '' }, ['excludeId'], ID_INVALID]
    ])('rejects %s with a clear message', (_, change, path, message) => {
        expect(relatedRecipeSearchSchema.safeParse({ q: '', page: 0, pageSize: 10, ...change }).error?.issues).toMatchObject([
            { path, message }
        ]);
    });
});
