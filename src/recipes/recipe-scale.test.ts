import { describe, expect, it } from 'vitest';
import { isScalable, parseScaleEntry, scaleQuantity } from './recipe-scale';

describe('scaleQuantity', () => {
    it('recalculates a quantity for the portions cooked, from the Servings it makes', () => {
        expect(scaleQuantity('250', { servings: 4, entered: 6 })).toBe('375');
    });

    it('multiplies a quantity by the multiplier when the Recipe has no Servings', () => {
        expect(scaleQuantity('0.5', { servings: null, entered: 2.5 })).toBe('1,25');
    });

    it.each([
        // 100 g for 3 portions, cooked for 1: 33,333… g.
        ['100', 3, 1, '33,33'],
        // 2/3 of 1 kg: 0,666… kg rounds up.
        ['1', 3, 2, '0,67'],
        // An exact half of a hundredth rounds up: 0,05 × 0,5 = 0,025.
        ['0.05', null, 0.5, '0,03'],
        // Trailing zeros are left out: 1,5 × 2 = 3.
        ['1.5', null, 2, '3'],
        ['1.25', 1, 1.2, '1,5'],
        ['99999.99', null, 100, '9999999']
    ])('scales %j for Servings %j and %j entered as %j', (quantity, servings, entered, expected) => {
        expect(scaleQuantity(quantity, { servings, entered })).toBe(expected);
    });

    it('keeps a quantity that would round to nothing at the smallest one shown, 0,01', () => {
        expect(scaleQuantity('0.01', { servings: 100, entered: 0.1 })).toBe('0,01');
    });
});

describe('parseScaleEntry', () => {
    it.each([
        ['4', 4],
        ['1,5', 1.5],
        ['1.5', 1.5],
        [' 2 ', 2],
        ['0,1', 0.1],
        ['0,25', 0.25],
        ['100', 100],
        ['100,00', 100],
        ['007', 7]
    ])('accepts %j as %j', (text, expected) => {
        expect(parseScaleEntry(text)).toBe(expected);
    });

    it.each([
        ['nothing', ''],
        ['only spaces', '   '],
        ['zero', '0'],
        ['below the smallest', '0,09'],
        ['above the largest', '100,01'],
        ['far above the largest', '1000'],
        ['negative', '-2'],
        ['three decimals', '1,125'],
        ['a decimal separator without digits after it', '2,'],
        ['a decimal separator without digits before it', ',5'],
        ['two decimal separators', '1,2,5'],
        ['a comma and a dot', '1.2,5'],
        ['an exponent', '1e1'],
        ['a multiplication sign', '2×'],
        ['words', 'dva'],
        ['Infinity', 'Infinity']
    ])('rejects %s (%j)', (_, text) => {
        expect(parseScaleEntry(text)).toBeNull();
    });
});

describe('isScalable', () => {
    const salt = { name: 'soľ', quantity: null, unit: 'št.' };

    it('is true when an Ingredient of any Section has a quantity', () => {
        const sections = [
            { name: null, ingredients: [salt], method: null },
            { name: null, ingredients: [{ name: 'múka', quantity: '250', unit: 'g' }], method: null }
        ];
        expect(isScalable(sections)).toBe(true);
    });

    it('is false when no Ingredient has a quantity, or there are none', () => {
        expect(isScalable([{ name: null, ingredients: [salt], method: null }])).toBe(false);
        expect(isScalable([{ name: null, ingredients: [], method: 'Podávame.' }])).toBe(false);
    });
});
