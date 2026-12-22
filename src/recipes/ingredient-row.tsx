import { TrashIcon } from '@heroicons/react/16/solid';
import { Button } from '@tfilo/tope-ui';
import type { ReactNode } from 'react';
import type { SortableItem } from '../components/sortable/sortable-list';

// An Ingredient takes one line on every screen: its name 60 %, its quantity 20 % and its Unit 20 % of the width left
// between the handle it is dragged by and the remove button.
// `min-w-none` lets a column, and the input in it (100 px at least in tope-ui), shrink so the line fits a phone.
const SHRINKING = 'min-w-none [&_input]:min-w-none';
const NAME = `${SHRINKING} flex-3`;
const QUANTITY = `${SHRINKING} flex-1`;
const UNIT = `${SHRINKING} flex-1`;
const BUTTON = 'shrink-0';

/** The one label above a Section's Ingredients; each field names itself with its placeholder. */
export function IngredientHeader({ label }: Readonly<{ label: string }>) {
    return <p>{label}</p>;
}

type IngredientRowProps = Readonly<{
    /** The handle the Ingredient is dragged by, at the start of the line. */
    handle: ReactNode;
    /** What the sortable list puts on the line: a ref to measure it, and where it is drawn while dragging. */
    sortable: SortableItem['item'];
    /** The fields, each without a visible label: a placeholder names it, and IngredientHeader labels them all. */
    name: ReactNode;
    quantity: ReactNode;
    unit: ReactNode;
    /** The translated label of the remove button: its accessible name and tooltip. */
    removeLabel: string;
    onRemove: () => void;
    'data-testid'?: string;
}>;

/**
 * One Ingredient of a Section in the Recipe form, on a single line, with the handle it is dragged by and an icon-only
 * button that removes it. While dragged, it is drawn above the others on the page's background.
 */
export function IngredientRow({
    handle,
    sortable,
    name,
    quantity,
    unit,
    removeLabel,
    onRemove,
    'data-testid': testId
}: IngredientRowProps) {
    return (
        <div
            {...sortable}
            className={`flex items-start gap-md ${sortable['data-sortable-dragging'] ? 'rounded-md bg-white shadow-lg' : ''}`}
        >
            <div className={BUTTON}>{handle}</div>
            <div className={NAME}>{name}</div>
            <div className={QUANTITY}>{quantity}</div>
            <div className={UNIT}>{unit}</div>
            <div className={BUTTON}>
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
