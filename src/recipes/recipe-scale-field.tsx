// The Recipe page's portions field: the portions it is cooked for, or a multiplier when it has no Servings.
import { useSelector } from '@tanstack/react-form';
import { useAppForm } from '@tfilo/tope-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatQuantity } from './ingredient-line';
import { isPageScalable } from './recipe-page';
import { isScaleEntry, SCALE_MAX, SCALE_MIN, type Scale } from './recipe-scale';
import type { RecipeDetail } from './recipes.server';

/**
 * The portions field for `recipe` and the Scale typed in it. It only changes what is shown; nothing is saved. While what
 * is typed is not valid, `scale` is undefined and the quantities are shown as saved. Only a page with a quantity to
 * recalculate offers scaling: otherwise `scaleField` is null.
 */
export function useScaleField(recipe: RecipeDetail): { scale: Scale | undefined; scaleField: ReactNode } {
    const { t } = useTranslation();
    // The portions cooked, or the multiplier, as typed.
    const scaleForm = useAppForm({ defaultValues: { entered: (recipe.servings ?? 1) as number | null } });
    const entered = useSelector(scaleForm.store, (state) => state.values.entered);
    const scale: Scale | undefined = isScaleEntry(entered) ? { servings: recipe.servings, entered } : undefined;
    if (!isPageScalable(recipe)) {
        return { scale, scaleField: null };
    }
    const scaleField = (
        // The one field whose label is beside it, not above (CODING_STANDARDS.md): a narrow input for a short number.
        <div className='flex items-baseline gap-md'>
            <label
                htmlFor='recipe-scale'
                data-testid='recipe-scale_label'
            >
                {t(recipe.servings === null ? 'recipes.detail.multiplier' : 'recipes.detail.portions')}
            </label>
            {/* tope-ui inputs are 100 px wide at least; the short error runs past the input on one line. */}
            <div className='w-[90px] [&_input]:min-w-none **:[[role=alert]]:whitespace-nowrap'>
                <scaleForm.AppField
                    name='entered'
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
    return { scale, scaleField };
}
