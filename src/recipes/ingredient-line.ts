import type { IngredientDetail } from './recipes.server';

/** A quantity as saved, such as "0.5", written with a decimal comma: "0,5". */
export function formatQuantity(quantity: string): string {
    return quantity.replace('.', ',');
}

/** An Ingredient as a recipe card reads it: quantity, Unit abbreviation and name ("250 g múka", "št. soľ"). */
export function ingredientLine({ quantity, unit, name }: IngredientDetail): string {
    return [quantity === null ? null : formatQuantity(quantity), unit, name].filter((part) => part !== null).join(' ');
}
