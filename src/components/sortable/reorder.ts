/** Where an item of a sortable list sits on the page, in page coordinates. */
export type Box = Readonly<{ left: number; top: number; width: number; height: number }>;

/** A point on the page. */
export type Point = Readonly<{ x: number; y: number }>;

/**
 * The place a dragged item would take if dropped now: that of the item, the dragged one included, whose box's centre is
 * nearest to the dragged item's centre. `boxes` are where the items sat when the drag started. Works for a column and
 * for a grid.
 */
export function dropIndex(boxes: readonly Box[], centre: Point): number {
    let nearest = 0;
    let nearestDistance = Infinity;
    boxes.forEach((box, index) => {
        const distance = Math.hypot(box.left + box.width / 2 - centre.x, box.top + box.height / 2 - centre.y);
        if (distance < nearestDistance) {
            nearest = index;
            nearestDistance = distance;
        }
    });
    return nearest;
}

/**
 * How many slots the item at `index` moves to make room while the item at `from` is dragged to `to`: one back (-1)
 * when the dragged item passes it going down, one on (+1) when it passes it going up, otherwise none.
 */
export function slotShift(index: number, from: number, to: number): -1 | 0 | 1 {
    if (from < index && index <= to) {
        return -1;
    }
    if (to <= index && index < from) {
        return 1;
    }
    return 0;
}

/** The place an arrow key moves the item at `index` of `length` items to, or undefined when it does not move it. */
export function keyboardTarget(key: string, index: number, length: number): number | undefined {
    if (key === 'ArrowUp' && index > 0) {
        return index - 1;
    }
    if (key === 'ArrowDown' && index < length - 1) {
        return index + 1;
    }
    return undefined;
}

/** How close to the top or bottom edge of the window, in pixels, dragging scrolls the page. */
const SCROLL_EDGE = 48;
/** The most pixels a frame scrolls, reached at the edge itself. */
const SCROLL_MAX_STEP = 16;

/**
 * The pixels the page scrolls in one frame while an item is dragged with the pointer `pointerY` pixels from the top of
 * a window `viewportHeight` pixels high: up (negative) near the top, down near the bottom, faster closer to the edge.
 */
export function edgeScrollStep(pointerY: number, viewportHeight: number): number {
    const depth = (distance: number) => Math.min(1, (SCROLL_EDGE - distance) / SCROLL_EDGE);
    if (pointerY < SCROLL_EDGE) {
        return -Math.round(depth(pointerY) * SCROLL_MAX_STEP);
    }
    const fromBottom = viewportHeight - pointerY;
    if (fromBottom < SCROLL_EDGE) {
        return Math.round(depth(fromBottom) * SCROLL_MAX_STEP);
    }
    return 0;
}
