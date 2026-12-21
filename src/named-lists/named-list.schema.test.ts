import { describe, expect, it } from 'vitest';
import { nameFormSchema, namedItemIdSchema, renameNamedItemSchema } from './named-list.schema';

const ITEM_ID = '0193a5e2-7c1d-7000-8000-000000000000';
const REQUIRED = 'Toto pole je povinné.';
const TOO_LONG = 'Názov môže mať najviac 50 znakov.';
const INVALID_ID = 'Neplatný identifikátor.';

describe('nameFormSchema', () => {
    it('accepts a name and trims it', () => {
        expect(nameFormSchema.parse({ name: '  Exotika ' })).toEqual({ name: 'Exotika' });
    });

    it('accepts a name of 1 and of 50 characters, accents included', () => {
        expect(nameFormSchema.safeParse({ name: 'E' }).success).toBe(true);
        expect(nameFormSchema.parse({ name: 'Š'.repeat(50) })).toEqual({ name: 'Š'.repeat(50) });
    });

    it('counts the length after trimming', () => {
        expect(nameFormSchema.parse({ name: ` ${'a'.repeat(50)} ` })).toEqual({ name: 'a'.repeat(50) });
    });

    it.each([
        ['an empty name', '', REQUIRED],
        ['a name of only spaces', '   ', REQUIRED],
        ['a name of 51 characters', 'a'.repeat(51), TOO_LONG],
        ['a number', 42, REQUIRED],
        ['null', null, REQUIRED],
        ['a missing name', undefined, REQUIRED]
    ])('rejects %s with a clear message', (_, name, message) => {
        expect(nameFormSchema.safeParse({ name }).error?.issues).toMatchObject([{ path: ['name'], message }]);
    });
});

describe('namedItemIdSchema', () => {
    it('accepts a UUID', () => {
        expect(namedItemIdSchema.safeParse({ id: ITEM_ID }).success).toBe(true);
    });

    it.each([
        ['an empty string', ''],
        ['a UUID with a missing digit', ITEM_ID.slice(0, -1)],
        ['a UUID with an extra part', `${ITEM_ID}-1`],
        ['a UUID with a non-hex character', `${ITEM_ID.slice(0, -1)}g`],
        ['a name', 'Exotika'],
        ['a number', 42],
        ['a missing id', undefined]
    ])('rejects %s with a clear message', (_, id) => {
        expect(namedItemIdSchema.safeParse({ id }).error?.issues).toMatchObject([{ path: ['id'], message: INVALID_ID }]);
    });
});

describe('renameNamedItemSchema', () => {
    it('accepts an id and a new name, and trims the name', () => {
        expect(renameNamedItemSchema.parse({ id: ITEM_ID, name: ' Huby ' })).toEqual({ id: ITEM_ID, name: 'Huby' });
    });

    it('rejects a missing id and an empty name, each under its own field', () => {
        expect(renameNamedItemSchema.safeParse({ name: '' }).error?.issues).toMatchObject([
            { path: ['id'], message: INVALID_ID },
            { path: ['name'], message: REQUIRED }
        ]);
    });
});
