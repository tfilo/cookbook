import type { SectionDetail } from './recipes.server';

/** What the quantities are scaled by: the portions or the multiplier the User entered, and the Recipe's Servings. */
export type Scale = { servings: number | null; entered: number };

/** The fewest and the most portions, or the smallest and the largest multiplier, the User can enter. */
export const SCALE_MIN = 0.1;
export const SCALE_MAX = 100;

/** Digits with at most two decimals after a dot: no sign, exponent or thousands separator. */
const SCALE_ENTRY = /^\d+(\.\d{1,2})?$/;

/**
 * The portions or the multiplier as the User typed them, with a decimal comma or a dot, such as "1,5"; null unless it
 * is a number from SCALE_MIN to SCALE_MAX with at most two decimals.
 */
export function parseScaleEntry(text: string): number | null {
    const normalized = text.trim().replace(',', '.');
    if (!SCALE_ENTRY.test(normalized)) {
        return null;
    }
    const entered = Number(normalized);
    return entered >= SCALE_MIN && entered <= SCALE_MAX ? entered : null;
}

/** A positive decimal with at most two decimals, such as "0.5", in hundredths: 50. */
function toHundredths(text: string): number {
    const [whole, fraction = ''] = text.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

/** Hundredths written as a number with a decimal comma and no trailing zeros: 1250 as "12,5". */
function formatHundredths(hundredths: number): string {
    const whole = Math.floor(hundredths / 100);
    const fraction = String(hundredths % 100)
        .padStart(2, '0')
        .replace(/0+$/, '');
    return fraction === '' ? String(whole) : `${whole},${fraction}`;
}

/**
 * A saved quantity (such as "0.5") recalculated for the portions cooked, or by the multiplier when the Recipe has no
 * Servings, written with a decimal comma and rounded to at most two decimals, half up, and to 0,01 at least.
 */
export function scaleQuantity(quantity: string, { servings, entered }: Scale): string {
    // Everything in whole hundredths, so the rounding is exact: entered has at most two decimals too.
    const numerator = toHundredths(quantity) * Math.round(entered * 100);
    const denominator = 100 * (servings ?? 1);
    const rounded = Math.floor((2 * numerator + denominator) / (2 * denominator));
    // An amount, however small, is never shown as none.
    return formatHundredths(Math.max(rounded, 1));
}

/** Whether a Recipe has anything to scale: an Ingredient with a quantity in any of its Sections. */
export function isScalable(sections: SectionDetail[]): boolean {
    return sections.some((section) => section.ingredients.some((ingredient) => ingredient.quantity !== null));
}
