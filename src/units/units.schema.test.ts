import { describe, expect, it } from 'vitest';
import { unitFormSchema, updateUnitSchema } from './units.schema';

const UNIT_ID = '0193a5e2-7c1d-7000-8000-000000000000';
const GROUP_ID = '0193a5e2-7c1d-7000-8000-000000000001';
const REQUIRED = 'Toto pole je povinné.';
const NAME_TOO_LONG = 'Názov môže mať najviac 50 znakov.';
const ABBREVIATION_TOO_LONG = 'Skratka môže mať najviac 20 znakov.';
const NO_UNIT_GROUP = 'Vyberte kategóriu jednotiek.';
const INVALID_ID = 'Neplatný identifikátor.';

const GRAM = { name: 'Gram', abbreviation: 'g', unitGroupId: GROUP_ID, requiresQuantity: true };

describe('unitFormSchema', () => {
    it('accepts a Unit and trims its name and abbreviation', () => {
        expect(unitFormSchema.parse({ ...GRAM, name: '  Gram ', abbreviation: ' g ' })).toEqual(GRAM);
    });

    it('accepts a Unit that requires no quantity', () => {
        expect(unitFormSchema.parse({ ...GRAM, requiresQuantity: false })).toEqual({ ...GRAM, requiresQuantity: false });
    });

    it('accepts a name of 50 and an abbreviation of 20 characters, accents included, counted after trimming', () => {
        const longest = { ...GRAM, name: ` ${'Š'.repeat(50)} `, abbreviation: ` ${'č'.repeat(20)} ` };

        expect(unitFormSchema.parse(longest)).toEqual({ ...GRAM, name: 'Š'.repeat(50), abbreviation: 'č'.repeat(20) });
    });

    it.each([
        ['an empty name', { name: '' }, 'name', REQUIRED],
        ['a name of only spaces', { name: '   ' }, 'name', REQUIRED],
        ['a name of 51 characters', { name: 'a'.repeat(51) }, 'name', NAME_TOO_LONG],
        ['a missing name', { name: undefined }, 'name', REQUIRED],
        ['an empty abbreviation', { abbreviation: '' }, 'abbreviation', REQUIRED],
        ['an abbreviation of only spaces', { abbreviation: '  ' }, 'abbreviation', REQUIRED],
        ['an abbreviation of 21 characters', { abbreviation: 'a'.repeat(21) }, 'abbreviation', ABBREVIATION_TOO_LONG],
        ['an abbreviation that is a number', { abbreviation: 1 }, 'abbreviation', REQUIRED],
        ['no Unit group chosen', { unitGroupId: '' }, 'unitGroupId', NO_UNIT_GROUP],
        ['a missing Unit group', { unitGroupId: undefined }, 'unitGroupId', NO_UNIT_GROUP],
        ['a Unit group id with a missing digit', { unitGroupId: GROUP_ID.slice(0, -1) }, 'unitGroupId', NO_UNIT_GROUP],
        ['a Unit group id with an extra part', { unitGroupId: `${GROUP_ID}-1` }, 'unitGroupId', NO_UNIT_GROUP],
        ['a Unit group given by its name', { unitGroupId: 'Hmotnosť' }, 'unitGroupId', NO_UNIT_GROUP],
        ['a missing quantity switch', { requiresQuantity: undefined }, 'requiresQuantity', REQUIRED],
        ['a quantity switch given as text', { requiresQuantity: 'true' }, 'requiresQuantity', REQUIRED],
        ['a quantity switch given as a number', { requiresQuantity: 1 }, 'requiresQuantity', REQUIRED]
    ])('rejects %s with a clear message', (_, change, field, message) => {
        expect(unitFormSchema.safeParse({ ...GRAM, ...change }).error?.issues).toMatchObject([{ path: [field], message }]);
    });
});

describe('updateUnitSchema', () => {
    it('accepts an id and the Unit, and trims it', () => {
        expect(updateUnitSchema.parse({ ...GRAM, id: UNIT_ID, name: ' Gram ' })).toEqual({ ...GRAM, id: UNIT_ID });
    });

    it.each([
        ['an empty id', ''],
        ['an id with a non-hex character', `${UNIT_ID.slice(0, -1)}g`],
        ['a missing id', undefined]
    ])('rejects %s with a clear message', (_, id) => {
        expect(updateUnitSchema.safeParse({ ...GRAM, id }).error?.issues).toMatchObject([{ path: ['id'], message: INVALID_ID }]);
    });
});
