// What the Recipe form derives from its options and from a refusal, kept apart from the form so it can be tested.
import { RecipeErrorCode, type IngredientPosition } from './recipes.errors';
import type { RecipeUnit } from './recipes.server';

/** The Units as Select options, grouped by Unit group; `units` are sorted by Unit group already. */
export function toUnitOptions(units: RecipeUnit[]) {
    const groups: { label: string; options: { value: string; label: string }[] }[] = [];
    for (const unit of units) {
        const option = { value: unit.id, label: `${unit.name} (${unit.abbreviation})` };
        const last = groups.at(-1);
        if (last?.label === unit.unitGroupName) {
            last.options.push(option);
        } else {
            groups.push({ label: unit.unitGroupName, options: [option] });
        }
    }
    return groups;
}

/** The form field a refusal about one Ingredient is shown under: its quantity, or its Unit when that is gone. */
export function ingredientField(error: string, { section, ingredient }: IngredientPosition) {
    const field = error === RecipeErrorCode.QUANTITY_REQUIRED ? 'quantity' : 'unitId';
    return `sections[${section}].ingredients[${ingredient}].${field}` as const;
}
