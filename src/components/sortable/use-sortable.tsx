import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { dropIndex, edgeScrollStep, keyboardTarget, slotShift, type Box, type Point } from './reorder';

type SortableOptions = Readonly<{
    /** How many items the list has. */
    count: number;
    /** Moves the item at `from` to `to`, the items between moving one place to make room. */
    onMove: (from: number, to: number) => void;
    /** The translated sentence a screen reader reads once the item at `from` has moved to `to`. */
    announcement: (from: number, to: number) => string;
    /** The translated instructions a screen reader reads on a handle: drag it, or press the up and down arrows. */
    instructions: string;
    /** The test id of the element the announcements are read from. */
    'data-testid'?: string;
}>;

/**
 * A drag going on: the item being dragged, the place it would be dropped at, how far it has moved on the page, and
 * where the items sat on the page when it started.
 */
type Drag = { from: number; to: number; offset: Point; boxes: Box[] };

/** What the pointer handlers need while dragging, kept out of render. */
type Gesture = {
    pointerId: number;
    from: number;
    /** The place the item would be dropped at now. */
    to: number;
    /** Where the items sat when the drag started, on the page. */
    boxes: Box[];
    /** Where the pointer started on the page, and where it is now in the window. */
    start: Point;
    client: Point;
    /** Whether the pointer has moved since the press: only a drag, not a press, scrolls the page near its edges. */
    moved: boolean;
    /** How far the page was scrolled when the dragged item was last drawn. */
    scrollY: number;
    frame: number;
};

const pagePoint = (client: Point): Point => ({ x: client.x + window.scrollX, y: client.y + window.scrollY });

const boxOf = (element: HTMLElement | null): Box => {
    const rect = element?.getBoundingClientRect() ?? { left: 0, top: 0, width: 0, height: 0 };
    return { left: rect.left + window.scrollX, top: rect.top + window.scrollY, width: rect.width, height: rect.height };
};

/** Marks the page while dragging, so styles.css shows the grabbing cursor wherever the pointer goes. */
const SORTING_ATTRIBUTE = 'data-sorting';

/**
 * A list whose items are reordered by dragging a handle, with a mouse, a finger or a pen, or with the up and down arrow
 * keys while the handle has focus; each move is announced to screen readers. Built on Pointer Events: the handle takes
 * no touch gestures (`touch-none`), so dragging it never scrolls the page, and the page scrolls when the pointer nears
 * its top or bottom edge. An item only moves within its own list.
 *
 * Spread `itemProps(index)` on each item, `handleProps(index)` on its handle, and render `liveRegion` once.
 */
export function useSortable({ count, onMove, announcement, instructions, 'data-testid': testId }: SortableOptions) {
    const items = useRef<(HTMLElement | null)[]>([]);
    const gesture = useRef<Gesture | null>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    /**
     * The last move's announcement. `odd` flips each move and adds an invisible space to every other one, so the live
     * region's text changes, and is read again, even when the words repeat.
     */
    const [message, setMessage] = useState({ text: '', odd: false });
    /** The place whose handle takes focus once the list has been drawn in its new order. */
    const focusAt = useRef<number | null>(null);
    const instructionsId = useId();

    // A list that goes away while an item is dragged stops scrolling the page and gives the cursor back.
    useEffect(
        () => () => {
            if (gesture.current) {
                cancelAnimationFrame(gesture.current.frame);
                document.documentElement.removeAttribute(SORTING_ATTRIBUTE);
            }
        },
        []
    );

    useLayoutEffect(() => {
        if (focusAt.current !== null) {
            items.current[focusAt.current]?.querySelector<HTMLElement>('[data-sortable-handle]')?.focus();
            focusAt.current = null;
        }
    });

    const move = (from: number, to: number) => {
        if (from !== to) {
            focusAt.current = to;
            onMove(from, to);
            setMessage((previous) => ({ text: announcement(from, to), odd: !previous.odd }));
        }
    };

    /** Follows the pointer: where the dragged item is drawn, and where it would be dropped. */
    const follow = (current: Gesture) => {
        const pointer = pagePoint(current.client);
        const offset = { x: pointer.x - current.start.x, y: pointer.y - current.start.y };
        const box = current.boxes[current.from];
        const centre = { x: box.left + box.width / 2 + offset.x, y: box.top + box.height / 2 + offset.y };
        current.to = dropIndex(current.boxes, centre);
        setDrag({ from: current.from, to: current.to, offset, boxes: current.boxes });
    };

    /**
     * Every frame until the drag ends: scrolls the page while the pointer is near its top or bottom edge, and draws the
     * dragged item again whenever the page has scrolled under it, by this or by a wheel.
     */
    const scrollNearEdges = () => {
        const current = gesture.current;
        if (!current) {
            return;
        }
        const step = current.moved ? edgeScrollStep(current.client.y, window.innerHeight) : 0;
        if (step !== 0) {
            window.scrollBy(0, step);
        }
        if (window.scrollY !== current.scrollY) {
            current.scrollY = window.scrollY;
            follow(current);
        }
        current.frame = requestAnimationFrame(scrollNearEdges);
    };

    /** Ends the drag, and returns it, or undefined when there is none. */
    const stop = () => {
        const current = gesture.current;
        if (current) {
            cancelAnimationFrame(current.frame);
            gesture.current = null;
            document.documentElement.removeAttribute(SORTING_ATTRIBUTE);
            setDrag(null);
        }
        return current ?? undefined;
    };

    /** Drops the dragged item where it is drawn, unless the list has changed meanwhile. */
    const drop = () => {
        const current = stop();
        if (current?.boxes.length === count) {
            move(current.from, current.to);
        }
    };

    /** Whether `event` comes from the pointer dragging an item. */
    const isDragging = (event: PointerEvent<HTMLElement>) => gesture.current?.pointerId === event.pointerId;

    const itemProps = (index: number) => {
        let style: CSSProperties | undefined;
        // Positions measured before an item was added or removed mid-drag no longer fit the list: it is drawn as is.
        if (drag?.boxes.length === count) {
            const { boxes } = drag;
            if (index === drag.from) {
                style = { transform: `translate(${drag.offset.x}px, ${drag.offset.y}px)`, position: 'relative', zIndex: 10 };
            } else {
                const shift = slotShift(index, drag.from, drag.to);
                const slot = boxes[index + shift];
                const box = boxes[index];
                style = { transform: `translate(${slot.left - box.left}px, ${slot.top - box.top}px)`, transition: 'transform 150ms ease' };
            }
        }
        return {
            ref: (element: HTMLElement | null) => {
                items.current[index] = element;
            },
            style,
            'data-sortable-dragging': drag?.from === index ? true : undefined
        };
    };

    const handleProps = (index: number) => ({
        'data-sortable-handle': true,
        'aria-describedby': instructionsId,
        onPointerDown: (event: PointerEvent<HTMLElement>) => {
            if (gesture.current || (event.pointerType === 'mouse' && event.button !== 0)) {
                return;
            }
            // No text selection and no focus change from the press: the handle takes focus itself.
            event.preventDefault();
            event.currentTarget.focus();
            event.currentTarget.setPointerCapture(event.pointerId);
            const client = { x: event.clientX, y: event.clientY };
            const boxes = items.current.slice(0, count).map(boxOf);
            gesture.current = {
                pointerId: event.pointerId,
                from: index,
                to: index,
                boxes,
                start: pagePoint(client),
                client,
                moved: false,
                scrollY: window.scrollY,
                frame: requestAnimationFrame(scrollNearEdges)
            };
            document.documentElement.setAttribute(SORTING_ATTRIBUTE, '');
            setDrag({ from: index, to: index, offset: { x: 0, y: 0 }, boxes });
        },
        onPointerMove: (event: PointerEvent<HTMLElement>) => {
            const current = gesture.current;
            if (current && isDragging(event)) {
                current.client = { x: event.clientX, y: event.clientY };
                current.moved = true;
                follow(current);
            }
        },
        onPointerUp: (event: PointerEvent<HTMLElement>) => {
            if (isDragging(event)) {
                drop();
            }
        },
        onPointerCancel: (event: PointerEvent<HTMLElement>) => {
            if (isDragging(event)) {
                stop();
            }
        },
        onLostPointerCapture: (event: PointerEvent<HTMLElement>) => {
            if (isDragging(event)) {
                stop();
            }
        },
        onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
            if (gesture.current) {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    stop();
                }
                return;
            }
            const target = keyboardTarget(event.key, index, count);
            if (target !== undefined) {
                event.preventDefault();
                move(index, target);
            }
        }
    });

    const liveRegion = (
        <>
            <span
                id={instructionsId}
                className='sr-only'
            >
                {instructions}
            </span>
            <span
                data-testid={testId}
                className='sr-only'
                aria-live='assertive'
                aria-atomic='true'
            >
                {message.text}
                {message.odd ? '\u00A0' : ''}
            </span>
        </>
    );

    return { itemProps, handleProps, liveRegion };
}
