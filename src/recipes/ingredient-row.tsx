import { TrashIcon } from '@heroicons/react/16/solid';
import { Button } from '@tfilo/tope-ui';
import type { ReactNode } from 'react';

// An Ingredient takes one line on every screen: its name 60 %, its quantity 20 % and its Unit 20 % of the width left
// beside the remove button.
// `min-w-none` lets a column, and the input in it (100 px at least in tope-ui), shrink so the line fits a phone.
const SHRINKING = 'min-w-none [&_input]:min-w-none';
const NAME = `${SHRINKING} flex-3`;
const QUANTITY = `${SHRINKING} flex-1`;
const UNIT = `${SHRINKING} flex-1`;
const REMOVE = 'shrink-0';

/** The one label above a Section's Ingredients; each field names itself with its placeholder. */
export function IngredientHeader({ label }: Readonly<{ label: string }>) {
    return <p>{label}</p>;
}

type IngredientRowProps = Readonly<{
    /** The fields, each without a visible label: a placeholder names it, and IngredientHeader labels them all. */
    name: ReactNode;
    quantity: ReactNode;
    unit: ReactNode;
    /** The translated label of the remove button: its accessible name and tooltip. */
    removeLabel: string;
    onRemove: () => void;
    'data-testid'?: string;
}>;

/** One Ingredient of a Section in the Recipe form, on a single line, with an icon-only button that removes it. */
export function IngredientRow({ name, quantity, unit, removeLabel, onRemove, 'data-testid': testId }: IngredientRowProps) {
    return (
        <div className='flex items-start gap-md'>
            <div className={NAME}>{name}</div>
            <div className={QUANTITY}>{quantity}</div>
            <div className={UNIT}>{unit}</div>
            <div className={REMOVE}>
                <Button
                    data-testid={testId}
                    icon={TrashIcon}
                    variant='transparent'
                    showChildren={false}
                    onClick={onRemove}
                >
                    {removeLabel}
                </Button>
            </div>
        </div>
    );
}
