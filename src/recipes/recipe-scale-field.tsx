// The Recipe page's portions field: the portions it is cooked for, or a multiplier when it has no Servings.
import { useSelector } from '@tanstack/react-form';
import { useAppForm } from '@tfilo/tope-ui';
import { useLayoutEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatQuantity } from './ingredient-line';
import { isPageScalable } from './recipe-page';
import { isScaleEntry, SCALE_MAX, SCALE_MIN, type Scale } from './recipe-scale';
import type { RecipeDetail } from './recipes.server';

/**
 * The portions field for `recipe` and the Scale typed in it. It only changes what is shown; nothing is saved. While what
 * is typed is not valid, `scale` is undefined and the quantities are shown as saved. Only a page with a quantity to
 * recalculate offers scaling: otherwise `scaleField` is null.
 *
 * `remembered` gives the portions to start with, or null for the Recipe's Servings. It is asked once, in the browser: the
 * server does not know them. `onEnter` is called with everything typed, null when it is not a number.
 *
 * Printed, the field is text instead, left out when the quantities are multiplied by 1.
 *
 * `typed` is what the User typed, or null while the field shows what it does by default.
 */
export function useScaleField(
    recipe: RecipeDetail,
    { remembered, onEnter }: { remembered: () => number | null; onEnter: (entered: number | null) => void }
): { scale: Scale | undefined; scaleField: ReactNode; typed: number | null } {
    const { t } = useTranslation();
    const unscaled = recipe.servings ?? 1;
    // The portions cooked, or the multiplier, as typed.
    const scaleForm = useAppForm({ defaultValues: { entered: unscaled as number | null } });
    const entered = useSelector(scaleForm.store, (state) => state.values.entered);
    const typed = entered === unscaled ? null : entered;
    const scale: Scale | undefined = isScaleEntry(entered) ? { servings: recipe.servings, entered } : undefined;
    // Before the browser paints, so the page does not flash the quantities as saved.
    useLayoutEffect(() => {
        const start = remembered();
        if (start !== null) {
            scaleForm.setFieldValue('entered', start, { dontRunListeners: true });
        }
        // Only when the page opens: later the field holds what the User types.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    if (!isPageScalable(recipe)) {
        return { scale, scaleField: null, typed };
    }
    const label = t(recipe.servings === null ? 'recipes.detail.multiplier' : 'recipes.detail.portions');
    // What the quantities shown are for: the Servings while what is typed is not valid.
    const shown = scale?.entered ?? recipe.servings;
    // On paper the portions are text. A Recipe printed without a multiplier has its quantities as saved.
    const printed = shown === null || (recipe.servings === null && shown === 1) ? null : `${label}: ${formatQuantity(String(shown))}`;
    const field = (
        // The one field whose label is beside it, not above (CODING_STANDARDS.md): a narrow input for a short number.
        <div className='flex items-baseline gap-md print:hidden'>
            <label
                htmlFor='recipe-scale'
                data-testid='recipe-scale_label'
            >
                {label}
            </label>
            {/* tope-ui inputs are 100 px wide at least; the short error runs past the input on one line. */}
            <div className='w-[90px] [&_input]:min-w-none **:[[role=alert]]:whitespace-nowrap'>
                <scaleForm.AppField
                    name='entered'
                    listeners={{ onChange: ({ value }) => onEnter(value) }}
                    validators={{
                        onChange: ({ value }) =>
                            isScaleEntry(value)
                                ? undefined
                                : t('validation.scale.invalid', {
                                      min: formatQuantity(String(SCALE_MIN)),
                                      max: formatQuantity(String(SCALE_MAX))
                                  })
                    }}
                >
                    {(field) => (
                        <field.Input
                            id='recipe-scale'
                            data-testid='recipe-scale'
                            type='number'
                            // The arrows add or take away one portion; decimals, such as 1,5, can still be typed.
                            // No `min`: the browser would count steps from it (0,1, 1,1, 2,1…). The validator checks it.
                            step={1}
                            max={SCALE_MAX}
                        />
                    )}
                </scaleForm.AppField>
            </div>
        </div>
    );
    const scaleField = (
        <>
            {field}
            {printed !== null && (
                <p
                    data-testid='recipe-scale-printed'
                    className='hidden print:block'
                >
                    {printed}
                </p>
            )}
        </>
    );
    return { scale, scaleField, typed };
}
