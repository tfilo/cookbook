import { describe, expect, it } from 'vitest';
import { isPageScalable, pageGallery, pageSources } from './recipe-page';
import type { RecipeContent } from './recipes.server';

/** A Recipe's content with the Pictures and Sources given, and no Sections. */
function content(name: string, pictures: string[], sources: string[]): RecipeContent {
    return {
        id: name,
        name,
        servings: null,
        sections: [],
        pictures,
        sources,
        author: 'jana',
        createdAt: '2026-12-22T10:00:00',
        editor: 'jana',
        updatedAt: '2026-12-22T10:00:00'
    };
}

describe('pageGallery', () => {
    it('gives the main Recipe’s Pictures first, then each Related recipe’s in order, each numbered within its Recipe', () => {
        const recipe = {
            ...content('Rezeň', ['r1', 'r2'], []),
            related: [content('Zemiaky', ['z1'], []), content('Šalát', ['s1', 's2'], [])]
        };
        expect(pageGallery(recipe)).toEqual([
            { id: 'r1', recipeName: 'Rezeň', number: 1 },
            { id: 'r2', recipeName: 'Rezeň', number: 2 },
            { id: 'z1', recipeName: 'Zemiaky', number: 1 },
            { id: 's1', recipeName: 'Šalát', number: 1 },
            { id: 's2', recipeName: 'Šalát', number: 2 }
        ]);
    });

    it('is empty when no Recipe on the page has a Picture', () => {
        expect(pageGallery({ ...content('Rezeň', [], []), related: [content('Zemiaky', [], [])] })).toEqual([]);
    });
});

describe('pageSources', () => {
    it('gives the main Recipe’s Sources first, then each Related recipe’s, each text once', () => {
        const recipe = {
            ...content('Rezeň', [], ['babka Mária', 'https://example.com/rezen']),
            related: [content('Zemiaky', [], ['https://example.com/zemiaky', 'babka Mária']), content('Šalát', [], ['kniha'])]
        };
        expect(pageSources(recipe)).toEqual(['babka Mária', 'https://example.com/rezen', 'https://example.com/zemiaky', 'kniha']);
    });

    it('keeps texts that differ only in letter case apart', () => {
        expect(pageSources({ ...content('Rezeň', [], ['Kniha']), related: [content('Zemiaky', [], ['kniha'])] })).toEqual([
            'Kniha',
            'kniha'
        ]);
    });
});

describe('isPageScalable', () => {
    const potatoes: RecipeContent = {
        ...content('Zemiaky', [], []),
        sections: [{ name: null, ingredients: [{ name: 'zemiaky', quantity: '500', unit: 'g' }], method: null }]
    };

    it('is true when only a Related recipe has a quantity', () => {
        expect(isPageScalable({ ...content('Rezeň', [], []), related: [potatoes] })).toBe(true);
    });

    it('is false when no Recipe on the page has a quantity', () => {
        expect(isPageScalable({ ...content('Rezeň', [], []), related: [content('Šalát', [], [])] })).toBe(false);
    });
});
