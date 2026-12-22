import type { SectionDetail } from './recipes.server';

/** What the quantities are scaled by: the portions or the multiplier the User entered, and the Recipe's Servings. */
export type Scale = { servings: number | null; entered: number };

/** The fewest and the most portions, or the smallest and the largest multiplier, the User can enter. */
export const SCALE_MIN = 0.1;
export const SCALE_MAX = 100;

/**
 * Whether the portions or the multiplier, as the number input gives it (null when empty or not a number), is one the
 * quantities can be scaled by: a number from SCALE_MIN to SCALE_MAX with at most two decimals.
 */
export function isScaleEntry(entered: number | null): entered is number {
    return (
        entered !== null &&
        entered >= SCALE_MIN &&
        entered <= SCALE_MAX &&
        // Hundredths stay whole: 1,25 is 125, while 1,125 is 112,5. The tolerance absorbs binary floating-point error.
        Math.abs(entered * 100 - Math.round(entered * 100)) < 1e-6
    );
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

/**
 * How a Related recipe is scaled along with the main Recipe's `scale`: to the same portions when both have Servings,
 * otherwise by the same multiplier, which is the portions cooked over the main Recipe's Servings, or the multiplier
 * entered when it has none. Undefined, so its quantities are shown as saved, while the main Recipe's are.
 */
export function relatedScale(scale: Scale | undefined, servings: number | null): Scale | undefined {
    if (scale === undefined || scale.servings === null || servings === null) {
        return scale;
    }
    return { servings, entered: scale.entered };
}

/** Whether a Recipe has anything to scale: an Ingredient with a quantity in any of its Sections. */
export function isScalable(sections: SectionDetail[]): boolean {
    return sections.some((section) => section.ingredients.some((ingredient) => ingredient.quantity !== null));
}
