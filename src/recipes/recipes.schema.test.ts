import { describe, expect, it } from 'vitest';
import { recipeFormSchema, recipeIdSchema } from './recipes.schema';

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

/** What the form holds for a Recipe with nothing optional filled in. */
const EMPTY_FORM = { name: 'Guláš', description: '', servings: '', categoryId: CATEGORY_ID, tagIds: [], method: '', sources: [] };

/** The Recipe that EMPTY_FORM saves. */
const MINIMAL = { name: 'Guláš', description: null, servings: null, categoryId: CATEGORY_ID, tagIds: [], method: null, sources: [] };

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
                method,
                sources: ['  https://example.com/gulas ', 'babka Mária']
            })
        ).toEqual({
            name: 'Guláš',
            description: 'Hustý a pikantný.',
            servings: 4,
            categoryId: CATEGORY_ID,
            tagIds: [TAG_ID, OTHER_TAG_ID],
            method,
            sources: ['https://example.com/gulas', 'babka Mária']
        });
    });

    it('keeps each Tag once', () => {
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, tagIds: [TAG_ID, OTHER_TAG_ID, TAG_ID] }).tagIds).toEqual([TAG_ID, OTHER_TAG_ID]);
    });

    it.each([[' \n\t \n'], ['\n\n']])('stores a Method of only whitespace %j as none', (method) => {
        expect(recipeFormSchema.parse({ ...EMPTY_FORM, method }).method).toBeNull();
    });

    it('accepts the longest values: name 100, description 160, Method 10 000, 20 Sources of 500 characters', () => {
        const longest = {
            ...EMPTY_FORM,
            name: ` ${'Š'.repeat(100)} `,
            description: ` ${'č'.repeat(160)} `,
            method: 'a'.repeat(10_000),
            sources: Array.from({ length: 20 }, () => ` ${'ž'.repeat(500)} `)
        };

        expect(recipeFormSchema.parse(longest)).toEqual({
            ...MINIMAL,
            name: 'Š'.repeat(100),
            description: 'č'.repeat(160),
            method: 'a'.repeat(10_000),
            sources: Array.from({ length: 20 }, () => 'ž'.repeat(500))
        });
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
        ['a Method of 10 001 characters', { method: 'a'.repeat(10_001) }, ['method'], METHOD_TOO_LONG],
        ['21 Sources', { sources: Array.from({ length: 21 }, () => 'babka Mária') }, ['sources'], TOO_MANY_SOURCES],
        ['an empty Source', { sources: ['babka Mária', ''] }, ['sources', 1], REQUIRED],
        ['a Source of only spaces', { sources: ['   '] }, ['sources', 0], REQUIRED],
        ['a Source of 501 characters', { sources: ['a'.repeat(501)] }, ['sources', 0], SOURCE_TOO_LONG]
    ])('rejects %s with a clear message', (_, change, path, message) => {
        expect(recipeFormSchema.safeParse({ ...EMPTY_FORM, ...change }).error?.issues).toMatchObject([{ path, message }]);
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
