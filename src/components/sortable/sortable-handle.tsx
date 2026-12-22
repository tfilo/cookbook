import { Bars2Icon } from '@heroicons/react/16/solid';
import { Button } from '@tfilo/tope-ui';
import type { SortableItem } from './sortable-list';

type SortableHandleProps = Readonly<{
    /** What `useSortable`'s `handleProps` gives for the item. */
    handle: SortableItem['handle'];
    /** Whether this item is being dragged. */
    dragging: boolean;
    /** The translated label: the handle's accessible name and tooltip. */
    label: string;
    'data-testid'?: string;
}>;

/**
 * The icon-only handle an item of a sortable list is dragged by: a grab cursor on hover, a grabbing one while dragged.
 * It takes no touch gestures, so dragging it does not scroll the page.
 */
export function SortableHandle({ handle, dragging, label, 'data-testid': testId }: SortableHandleProps) {
    return (
        <Button
            {...handle}
            data-testid={testId}
            icon={Bars2Icon}
            variant='transparent'
            showChildren={false}
            additionalClassName={`min-h-[32px] min-w-[32px] touch-none select-none ${dragging ? 'cursor-grabbing!' : 'cursor-grab!'}`}
        >
            {label}
        </Button>
    );
}
