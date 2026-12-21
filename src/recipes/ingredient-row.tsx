import { TrashIcon } from '@heroicons/react/16/solid';
import { Button } from '@tfilo/tope-ui';
import type { ReactNode } from 'react';

// An Ingredient takes one line on every screen: its name 60 %, its quantity 20 % and its Unit 20 % of the width left
// beside the remove button. The header and the rows share these widths, so the labels stand above their fields.
// `min-w-none` lets a column, and the input in it (100 px at least in tope-ui), shrink so the line fits a phone.
const SHRINKING = 'min-w-none [&_input]:min-w-none';
const NAME = `${SHRINKING} flex-3`;
const QUANTITY = `${SHRINKING} flex-1`;
const UNIT = `${SHRINKING} flex-1`;
const REMOVE = 'shrink-0';

/** The icon-only remove button. The header holds an invisible one, so its labels line up with the fields. */
function RemoveButton({
    label,
    onClick,
    testId,
    hidden = false
}: Readonly<{ label: string; onClick?: () => void; testId?: string; hidden?: boolean }>) {
    return (
        <Button
            data-testid={testId}
            icon={TrashIcon}
            variant='transparent'
            showChildren={false}
            tabIndex={hidden ? -1 : undefined}
            onClick={onClick}
        >
            {label}
        </Button>
    );
}

/** The labels above a Section's Ingredients, in place of a label on each field. */
export function IngredientHeader({ name, quantity, unit }: Readonly<{ name: string; quantity: string; unit: string }>) {
    return (
        <div
            aria-hidden
            className='flex gap-md text-sm text-secondary'
        >
            <span className={`${NAME} truncate`}>{name}</span>
            <span className={`${QUANTITY} truncate`}>{quantity}</span>
            <span className={`${UNIT} truncate`}>{unit}</span>
            <div className={`${REMOVE} invisible h-none`}>
                <RemoveButton
                    label=''
                    hidden
                />
            </div>
        </div>
    );
}

type IngredientRowProps = Readonly<{
    /** The fields, each without a visible label: IngredientHeader shows them. */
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
                <RemoveButton
                    label={removeLabel}
                    onClick={onRemove}
                    testId={testId}
                />
            </div>
        </div>
    );
}
