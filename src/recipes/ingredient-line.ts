import type { IngredientDetail } from './recipes.server';
import { scaleQuantity, type Scale } from './recipe-scale';

/** A quantity as saved, such as "0.5", written with a decimal comma: "0,5". */
export function formatQuantity(quantity: string): string {
    return quantity.replace('.', ',');
}

/**
 * An Ingredient as a recipe card reads it: quantity, Unit abbreviation and name ("250 g múka", "št. soľ"). With a
 * scale its quantity is recalculated (scaleQuantity); one without a quantity stays as it is.
 */
export function ingredientLine({ quantity, unit, name }: IngredientDetail, scale?: Scale): string {
    const shown = quantity === null ? null : scale === undefined ? formatQuantity(quantity) : scaleQuantity(quantity, scale);
    return [shown, unit, name].filter((part) => part !== null).join(' ');
}
