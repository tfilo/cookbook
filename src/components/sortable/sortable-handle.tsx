import { Bars2Icon } from '@heroicons/react/16/solid';
import { Button } from '@tfilo/tope-ui';
import type { SortableItem } from './sortable-list';

type SortableHandleProps = Readonly<{
    /** What `useSortable`'s `handleProps` gives for the item. */
    handle: SortableItem['handle'];
    /** The translated label: the handle's accessible name and tooltip. */
    label: string;
    'data-testid'?: string;
}>;

/**
 * The icon-only handle an item of a sortable list is dragged by, with a grab cursor on hover; while dragging, styles.css
 * makes the cursor grabbing. It takes no touch gestures, so dragging it does not scroll the page, and an iOS long press
 * shows no menu that would cancel the drag.
 */
export function SortableHandle({ handle, label, 'data-testid': testId }: SortableHandleProps) {
    return (
        <Button
            {...handle}
            data-testid={testId}
            icon={Bars2Icon}
            variant='transparent'
            showChildren={false}
            additionalClassName='min-h-[32px] min-w-[32px] cursor-grab! touch-none select-none [-webkit-touch-callout:none]'
        >
            {label}
        </Button>
    );
}
