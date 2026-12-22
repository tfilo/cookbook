import { describe, expect, it } from 'vitest';
import { keyStep, largeFilesToLoad, stepTo, swipeStep } from './picture-lightbox-navigation';

describe('stepTo', () => {
    it('moves to the next and the previous Picture', () => {
        expect(stepTo(1, 3, 1)).toBe(2);
        expect(stepTo(1, 3, -1)).toBe(0);
    });

    it('goes round: from the last on to the first, and from the first back to the last', () => {
        expect(stepTo(2, 3, 1)).toBe(0);
        expect(stepTo(0, 3, -1)).toBe(2);
        expect(stepTo(1, 2, 1)).toBe(0);
        expect(stepTo(0, 2, -1)).toBe(1);
    });

    it('has nowhere to go with only one Picture', () => {
        expect(stepTo(0, 1, 1)).toBeNull();
        expect(stepTo(0, 1, -1)).toBeNull();
    });
});

describe('keyStep', () => {
    it('moves back with ArrowLeft and on with ArrowRight', () => {
        expect(keyStep('ArrowLeft')).toBe(-1);
        expect(keyStep('ArrowRight')).toBe(1);
    });

    it('does not move with other keys', () => {
        for (const key of ['ArrowUp', 'ArrowDown', 'Enter', ' ', 'Tab', 'a']) {
            expect(keyStep(key)).toBeNull();
        }
    });
});

describe('swipeStep', () => {
    it('moves on when swiped to the left and back when swiped to the right', () => {
        expect(swipeStep(-120, 10)).toBe(1);
        expect(swipeStep(120, -10)).toBe(-1);
    });

    it('moves from 50 pixels sideways, not less', () => {
        expect(swipeStep(-50, 0)).toBe(1);
        expect(swipeStep(50, 0)).toBe(-1);
        expect(swipeStep(-49, 0)).toBeNull();
        expect(swipeStep(49, 0)).toBeNull();
        expect(swipeStep(0, 0)).toBeNull();
    });

    it('does not move when the finger went more up or down than sideways', () => {
        expect(swipeStep(-80, 80)).toBeNull();
        expect(swipeStep(80, -200)).toBeNull();
    });
});

describe('largeFilesToLoad', () => {
    const ids = ['a', 'b', 'c'];

    it('loads the large file of the Picture shown and of the next one', () => {
        expect(largeFilesToLoad(ids, 0)).toEqual(['/pictures/a/large', '/pictures/b/large']);
        expect(largeFilesToLoad(ids, 1)).toEqual(['/pictures/b/large', '/pictures/c/large']);
    });

    it('loads the first one ahead when the last is shown', () => {
        expect(largeFilesToLoad(ids, 2)).toEqual(['/pictures/c/large', '/pictures/a/large']);
    });

    it('loads only the Picture shown when it is the only one', () => {
        expect(largeFilesToLoad(['a'], 0)).toEqual(['/pictures/a/large']);
    });
});
