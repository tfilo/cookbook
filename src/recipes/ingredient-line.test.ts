import { describe, expect, it } from 'vitest';
import { formatQuantity, ingredientLine } from './ingredient-line';

describe('formatQuantity', () => {
    it.each([
        ['250', '250'],
        ['0.5', '0,5'],
        ['1.25', '1,25'],
        ['99999.99', '99999,99']
    ])('writes %j as %j', (quantity, expected) => {
        expect(formatQuantity(quantity)).toBe(expected);
    });
});

describe('ingredientLine', () => {
    it('reads quantity, Unit abbreviation and name', () => {
        expect(ingredientLine({ quantity: '0.5', unit: 'kg', name: 'múka hladká' })).toBe('0,5 kg múka hladká');
    });

    it('leaves out a quantity that was not given', () => {
        expect(ingredientLine({ quantity: null, unit: 'št.', name: 'soľ' })).toBe('št. soľ');
    });

    it('reads the quantity scaled for the portions cooked', () => {
        expect(ingredientLine({ quantity: '0.5', unit: 'kg', name: 'múka hladká' }, { servings: 4, entered: 6 })).toBe(
            '0,75 kg múka hladká'
        );
    });

    it('leaves an Ingredient without a quantity as it is when scaled', () => {
        expect(ingredientLine({ quantity: null, unit: 'št.', name: 'soľ' }, { servings: null, entered: 2 })).toBe('št. soľ');
    });
});
