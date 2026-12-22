import { describe, expect, it } from 'vitest';
import { ingredientField, toUnitOptions } from './recipe-form-fields';
import { RecipeErrorCode } from './recipes.errors';
import type { RecipeUnit } from './recipes.server';

const unit = (id: string, name: string, abbreviation: string, unitGroupName: string): RecipeUnit => ({
    id,
    name,
    abbreviation,
    requiresQuantity: true,
    unitGroupName
});

describe('toUnitOptions', () => {
    it('groups the Units by Unit group, in the order given, each labelled with its abbreviation', () => {
        const units = [unit('g', 'Gram', 'g', 'Hmotnosť'), unit('kg', 'Kilogram', 'kg', 'Hmotnosť'), unit('ks', 'Kus', 'ks', 'Ostatné')];

        expect(toUnitOptions(units)).toEqual([
            {
                label: 'Hmotnosť',
                options: [
                    { value: 'g', label: 'Gram (g)' },
                    { value: 'kg', label: 'Kilogram (kg)' }
                ]
            },
            { label: 'Ostatné', options: [{ value: 'ks', label: 'Kus (ks)' }] }
        ]);
    });

    it('gives no groups for no Units', () => {
        expect(toUnitOptions([])).toEqual([]);
    });
});

describe('ingredientField', () => {
    it('shows a missing quantity under the Ingredient’s quantity', () => {
        expect(ingredientField(RecipeErrorCode.QUANTITY_REQUIRED, { section: 1, ingredient: 2 })).toBe(
            'sections[1].ingredients[2].quantity'
        );
    });

    it('shows any other refusal about an Ingredient under its Unit', () => {
        expect(ingredientField(RecipeErrorCode.UNIT_NOT_FOUND, { section: 0, ingredient: 3 })).toBe('sections[0].ingredients[3].unitId');
    });
});
