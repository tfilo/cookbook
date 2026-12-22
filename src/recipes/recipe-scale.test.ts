import { describe, expect, it } from 'vitest';
import { isScaleEntry, isScalable, relatedScale, scaleQuantity } from './recipe-scale';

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

describe('isScaleEntry', () => {
    it.each([4, 1.5, 0.1, 0.25, 100])('accepts %j', (entered) => {
        expect(isScaleEntry(entered)).toBe(true);
    });

    it.each([
        // The number input gives null when it is empty or holds what is not a number.
        ['nothing', null],
        ['zero', 0],
        ['below the smallest', 0.09],
        ['above the largest', 100.01],
        ['far above the largest', 1000],
        ['negative', -2],
        ['three decimals', 1.125],
        ['not a number', Number.NaN],
        ['Infinity', Number.POSITIVE_INFINITY]
    ])('rejects %s (%j)', (_, entered) => {
        expect(isScaleEntry(entered)).toBe(false);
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

describe('relatedScale', () => {
    it('scales a Related recipe to the same portions when both have Servings', () => {
        const scale = relatedScale({ servings: 4, entered: 6 }, 2);
        expect(scale).toEqual({ servings: 2, entered: 6 });
        // 500 g of potatoes for 2 portions, cooked for 6.
        expect(scaleQuantity('500', scale!)).toBe('1500');
    });

    it('scales a Related recipe without Servings by the main Recipe’s multiplier: the portions cooked over its Servings', () => {
        const scale = relatedScale({ servings: 4, entered: 6 }, null);
        // 6 of 4 portions is 1,5 times as much.
        expect(scaleQuantity('100', scale!)).toBe('150');
        expect(scaleQuantity('1', relatedScale({ servings: 3, entered: 2 }, null)!)).toBe('0,67');
    });

    it('scales a Related recipe by the multiplier entered when the main Recipe has no Servings', () => {
        const scale = relatedScale({ servings: null, entered: 2 }, 4);
        expect(scaleQuantity('500', scale!)).toBe('1000');
    });

    it('scales a Related recipe by the multiplier entered when neither Recipe has Servings', () => {
        expect(scaleQuantity('500', relatedScale({ servings: null, entered: 1.5 }, null)!)).toBe('750');
    });

    it('leaves the quantities as saved while what is entered is not valid', () => {
        expect(relatedScale(undefined, 4)).toBeUndefined();
    });
});
