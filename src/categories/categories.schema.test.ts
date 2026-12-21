import { describe, expect, it } from 'vitest';
import { categoryIdSchema, createCategorySchema, renameCategorySchema } from './categories.schema';

const CATEGORY_ID = '0193a5e2-7c1d-7000-8000-000000000000';
const REQUIRED = 'Toto pole je povinné.';
const TOO_LONG = 'Názov môže mať najviac 50 znakov.';
const INVALID_ID = 'Neplatný identifikátor kategórie.';

describe('createCategorySchema', () => {
    it('accepts a name and trims it', () => {
        expect(createCategorySchema.parse({ name: '  Polievky ' })).toEqual({ name: 'Polievky' });
    });

    it('accepts a name of 1 and of 50 characters, accents included', () => {
        expect(createCategorySchema.safeParse({ name: 'P' }).success).toBe(true);
        expect(createCategorySchema.parse({ name: 'Č'.repeat(50) })).toEqual({ name: 'Č'.repeat(50) });
    });

    it('counts the length after trimming', () => {
        expect(createCategorySchema.parse({ name: ` ${'a'.repeat(50)} ` })).toEqual({ name: 'a'.repeat(50) });
    });

    it.each([
        ['an empty name', '', REQUIRED],
        ['a name of only spaces', '   ', REQUIRED],
        ['a name of 51 characters', 'a'.repeat(51), TOO_LONG],
        ['a number', 42, REQUIRED],
        ['null', null, REQUIRED],
        ['a missing name', undefined, REQUIRED]
    ])('rejects %s with a clear message', (_, name, message) => {
        expect(createCategorySchema.safeParse({ name }).error?.issues).toMatchObject([{ path: ['name'], message }]);
    });
});

describe('categoryIdSchema', () => {
    it('accepts a UUID', () => {
        expect(categoryIdSchema.safeParse({ categoryId: CATEGORY_ID }).success).toBe(true);
    });

    it.each([
        ['an empty string', ''],
        ['a UUID with a missing digit', CATEGORY_ID.slice(0, -1)],
        ['a UUID with an extra part', `${CATEGORY_ID}-1`],
        ['a UUID with a non-hex character', `${CATEGORY_ID.slice(0, -1)}g`],
        ['a name', 'Polievky'],
        ['a number', 42],
        ['a missing id', undefined]
    ])('rejects %s with a clear message', (_, categoryId) => {
        expect(categoryIdSchema.safeParse({ categoryId }).error?.issues).toMatchObject([{ path: ['categoryId'], message: INVALID_ID }]);
    });
});

describe('renameCategorySchema', () => {
    it('accepts an id and a new name, and trims the name', () => {
        expect(renameCategorySchema.parse({ categoryId: CATEGORY_ID, name: ' Dezerty ' })).toEqual({
            categoryId: CATEGORY_ID,
            name: 'Dezerty'
        });
    });

    it('rejects a missing id and an empty name, each under its own field', () => {
        expect(renameCategorySchema.safeParse({ name: '' }).error?.issues).toMatchObject([
            { path: ['categoryId'], message: INVALID_ID },
            { path: ['name'], message: REQUIRED }
        ]);
    });
});
