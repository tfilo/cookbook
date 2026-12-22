import { describe, expect, it } from 'vitest';
import { dropIndex, edgeScrollStep, keyboardTarget, slotShift } from './reorder';

/** Four rows 40 px high, one under the other, starting 100 px down the page. */
const ROWS = [0, 1, 2, 3].map((index) => ({ left: 0, top: 100 + index * 40, width: 300, height: 40 }));

/** The centre of the row at `index`, moved down by `dy`. */
const centreOf = (index: number, dy = 0) => ({ x: 150, y: 120 + index * 40 + dy });

describe('dropIndex', () => {
    it('keeps the item in place while it has not moved past half of a neighbour', () => {
        expect(dropIndex(ROWS, centreOf(1, 19))).toBe(1);
        expect(dropIndex(ROWS, centreOf(1, -19))).toBe(1);
    });

    it('takes the place of the row whose centre it is nearest', () => {
        expect(dropIndex(ROWS, centreOf(1, 21))).toBe(2);
        expect(dropIndex(ROWS, centreOf(1, -21))).toBe(0);
        expect(dropIndex(ROWS, centreOf(0, 110))).toBe(3);
    });

    it('stops at the first and the last place when dragged past the list', () => {
        expect(dropIndex(ROWS, { x: 150, y: -500 })).toBe(0);
        expect(dropIndex(ROWS, { x: 150, y: 5000 })).toBe(3);
    });

    it('finds the nearest place in a grid too', () => {
        const grid = [
            { left: 0, top: 0, width: 100, height: 100 },
            { left: 100, top: 0, width: 100, height: 100 },
            { left: 0, top: 100, width: 100, height: 100 },
            { left: 100, top: 100, width: 100, height: 100 }
        ];
        expect(dropIndex(grid, { x: 160, y: 140 })).toBe(3);
        expect(dropIndex(grid, { x: 40, y: 140 })).toBe(2);
    });
});

describe('slotShift', () => {
    it('moves the items between the dragged one and its new place one slot back when it goes down', () => {
        expect([0, 1, 2, 3, 4].map((index) => slotShift(index, 1, 3))).toEqual([0, 0, -1, -1, 0]);
    });

    it('moves them one slot on when it goes up', () => {
        expect([0, 1, 2, 3, 4].map((index) => slotShift(index, 3, 1))).toEqual([0, 1, 1, 0, 0]);
    });

    it('moves nothing while it stays in place', () => {
        expect([0, 1, 2].map((index) => slotShift(index, 1, 1))).toEqual([0, 0, 0]);
    });
});

describe('keyboardTarget', () => {
    it('moves up with ArrowUp and down with ArrowDown', () => {
        expect(keyboardTarget('ArrowUp', 2, 4)).toBe(1);
        expect(keyboardTarget('ArrowDown', 2, 4)).toBe(3);
    });

    it('does not move past the first or the last place', () => {
        expect(keyboardTarget('ArrowUp', 0, 4)).toBeUndefined();
        expect(keyboardTarget('ArrowDown', 3, 4)).toBeUndefined();
    });

    it('ignores other keys', () => {
        expect(keyboardTarget('Enter', 1, 4)).toBeUndefined();
        expect(keyboardTarget('ArrowLeft', 1, 4)).toBeUndefined();
    });
});

describe('edgeScrollStep', () => {
    const VIEWPORT = 800;

    it('does not scroll away from the edges', () => {
        expect(edgeScrollStep(400, VIEWPORT)).toBe(0);
        expect(edgeScrollStep(60, VIEWPORT)).toBe(0);
        expect(edgeScrollStep(740, VIEWPORT)).toBe(0);
    });

    it('scrolls up near the top and down near the bottom, faster the closer to the edge', () => {
        expect(edgeScrollStep(30, VIEWPORT)).toBeLessThan(0);
        expect(edgeScrollStep(5, VIEWPORT)).toBeLessThan(edgeScrollStep(30, VIEWPORT));
        expect(edgeScrollStep(770, VIEWPORT)).toBeGreaterThan(0);
        expect(edgeScrollStep(795, VIEWPORT)).toBeGreaterThan(edgeScrollStep(770, VIEWPORT));
    });

    it('scrolls at most at full speed past the edge', () => {
        expect(edgeScrollStep(-50, VIEWPORT)).toBe(edgeScrollStep(0, VIEWPORT));
        expect(edgeScrollStep(900, VIEWPORT)).toBe(edgeScrollStep(VIEWPORT, VIEWPORT));
    });
});
