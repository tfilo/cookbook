import { pictureUrl } from './pictures.schema';

// What the Picture lightbox on the Recipe page (the Pictures full screen) does, apart from drawing it.

/** A move to the previous Picture (-1) or the next one (1). */
export type Step = -1 | 1;

/** The index `delta` Pictures away from `index` among `count`, or null when there is none: no previous before the first, no next after the last. */
export function stepTo(index: number, count: number, delta: Step): number | null {
    const target = index + delta;
    return target >= 0 && target < count ? target : null;
}

/** The step a key moves the lightbox by: ArrowLeft to the previous Picture, ArrowRight to the next, null for any other key. */
export function keyStep(key: string): Step | null {
    if (key === 'ArrowLeft') {
        return -1;
    }
    return key === 'ArrowRight' ? 1 : null;
}

/** The fewest pixels a finger moves sideways for a swipe. */
const SWIPE_MIN = 50;

/**
 * The step a swipe moves the lightbox by, from how far the finger went sideways (`dx`) and up or down (`dy`): to the
 * left on to the next Picture, to the right back to the previous one. Null when it went less than SWIPE_MIN sideways or
 * more up or down than sideways.
 */
export function swipeStep(dx: number, dy: number): Step | null {
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dy) >= Math.abs(dx)) {
        return null;
    }
    return dx < 0 ? 1 : -1;
}

/** The large files the lightbox loads while it shows the Picture at `index`: that one's and, ahead, the next one's. */
export function largeFilesToLoad(pictureIds: readonly string[], index: number): string[] {
    return pictureIds.slice(index, index + 2).map((id) => pictureUrl(id, 'large'));
}
