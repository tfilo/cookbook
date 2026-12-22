import { Fragment, type ReactNode } from 'react';
import { useSortable } from './use-sortable';

type Sortable = ReturnType<typeof useSortable>;

/** What one item of a SortableList is drawn with. */
export type SortableItem = Readonly<{
    /** Spread on the item's outermost element. */
    item: ReturnType<Sortable['itemProps']>;
    /** Spread on the handle it is dragged by, such as a SortableHandle's `handle`. */
    handle: ReturnType<Sortable['handleProps']>;
    /** Whether this item is being dragged. */
    dragging: boolean;
}>;

type SortableListProps = Parameters<typeof useSortable>[0] &
    Readonly<{
        /** Draws the item at `index`. Items have no identity of their own: a position is its item's key. */
        children: (index: number, sortable: SortableItem) => ReactNode;
    }>;

/** `count` items reordered by dragging their handles or with the arrow keys, as `useSortable` describes. */
export function SortableList({ children, ...options }: SortableListProps) {
    const { itemProps, handleProps, liveRegion, dragging } = useSortable(options);
    return (
        <>
            {Array.from({ length: options.count }, (_, index) => (
                <Fragment key={index}>
                    {children(index, { item: itemProps(index), handle: handleProps(index), dragging: dragging === index })}
                </Fragment>
            ))}
            {liveRegion}
        </>
    );
}
