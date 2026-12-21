import { describe, expect, it } from 'vitest';
import { createTagSchema, renameTagSchema, tagIdSchema } from './tags.schema';

const TAG_ID = '0193a5e2-7c1d-7000-8000-000000000000';
const REQUIRED = 'Toto pole je povinné.';
const TOO_LONG = 'Názov môže mať najviac 50 znakov.';
const INVALID_ID = 'Neplatný identifikátor značky.';

describe('createTagSchema', () => {
    it('accepts a name and trims it', () => {
        expect(createTagSchema.parse({ name: '  Exotika ' })).toEqual({ name: 'Exotika' });
    });

    it('accepts a name of 1 and of 50 characters, accents included', () => {
        expect(createTagSchema.safeParse({ name: 'E' }).success).toBe(true);
        expect(createTagSchema.parse({ name: 'Š'.repeat(50) })).toEqual({ name: 'Š'.repeat(50) });
    });

    it('counts the length after trimming', () => {
        expect(createTagSchema.parse({ name: ` ${'a'.repeat(50)} ` })).toEqual({ name: 'a'.repeat(50) });
    });

    it.each([
        ['an empty name', '', REQUIRED],
        ['a name of only spaces', '   ', REQUIRED],
        ['a name of 51 characters', 'a'.repeat(51), TOO_LONG],
        ['a number', 42, REQUIRED],
        ['null', null, REQUIRED],
        ['a missing name', undefined, REQUIRED]
    ])('rejects %s with a clear message', (_, name, message) => {
        expect(createTagSchema.safeParse({ name }).error?.issues).toMatchObject([{ path: ['name'], message }]);
    });
});

describe('tagIdSchema', () => {
    it('accepts a UUID', () => {
        expect(tagIdSchema.safeParse({ tagId: TAG_ID }).success).toBe(true);
    });

    it.each([
        ['an empty string', ''],
        ['a UUID with a missing digit', TAG_ID.slice(0, -1)],
        ['a UUID with an extra part', `${TAG_ID}-1`],
        ['a UUID with a non-hex character', `${TAG_ID.slice(0, -1)}g`],
        ['a name', 'Exotika'],
        ['a number', 42],
        ['a missing id', undefined]
    ])('rejects %s with a clear message', (_, tagId) => {
        expect(tagIdSchema.safeParse({ tagId }).error?.issues).toMatchObject([{ path: ['tagId'], message: INVALID_ID }]);
    });
});

describe('renameTagSchema', () => {
    it('accepts an id and a new name, and trims the name', () => {
        expect(renameTagSchema.parse({ tagId: TAG_ID, name: ' Huby ' })).toEqual({ tagId: TAG_ID, name: 'Huby' });
    });

    it('rejects a missing id and an empty name, each under its own field', () => {
        expect(renameTagSchema.safeParse({ name: '' }).error?.issues).toMatchObject([
            { path: ['tagId'], message: INVALID_ID },
            { path: ['name'], message: REQUIRED }
        ]);
    });
});
