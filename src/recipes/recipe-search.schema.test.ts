import { describe, expect, it } from 'vitest';
import {
    DEFAULT_RECIPE_SEARCH,
    pageCount,
    recipeSearchSchema,
    SEARCH_TAGS_MAX,
    SEARCH_TEXT_MAX_LENGTH,
    withKnownChoices
} from './recipe-search.schema';

const CATEGORY_ID = '0193a5e2-7c1d-7000-8000-000000000001';
const TAG_ID = '0193a5e2-7c1d-7000-8000-000000000002';
const OTHER_TAG_ID = '0193a5e2-7c1d-7000-8000-000000000003';

const parse = (search: Record<string, unknown>) => recipeSearchSchema.parse(search);

describe('recipeSearchSchema', () => {
    it('gives the default for an empty address: everything, the last changed first, page 1', () => {
        expect(parse({})).toEqual({ q: '', category: '', tags: [], sort: 'updated', order: 'desc', page: 1 });
        expect(DEFAULT_RECIPE_SEARCH).toEqual(parse({}));
    });

    it('keeps a valid search, filters, sort and page', () => {
        expect(
            parse({ q: '  kapusta ', category: CATEGORY_ID, tags: [TAG_ID, OTHER_TAG_ID, TAG_ID], sort: 'name', order: 'asc', page: 3 })
        ).toEqual({ q: 'kapusta', category: CATEGORY_ID, tags: [TAG_ID, OTHER_TAG_ID], sort: 'name', order: 'asc', page: 3 });
    });

    it.each(['name', 'created', 'updated'])('accepts sorting by %s', (sort) => {
        expect(parse({ sort }).sort).toBe(sort);
    });

    it.each(['asc', 'desc'])('accepts the direction %s', (order) => {
        expect(parse({ order }).order).toBe(order);
    });

    it.each([['author'], ['Name'], [''], [1], [null], [['name']]])('falls back to the changed time for the unknown sort %j', (sort) => {
        expect(parse({ sort, order: 'asc' })).toMatchObject({ sort: 'updated', order: 'asc' });
    });

    it.each([['up'], ['ASC'], [''], [0], [null]])('falls back to newest first for the unknown direction %j', (order) => {
        expect(parse({ sort: 'name', order })).toMatchObject({ sort: 'name', order: 'desc' });
    });

    it.each([[0], [-1], [1.5], ['2'], ['abc'], [Number.NaN], [Infinity], [10_001], [null], [[2]]])(
        'falls back to page 1 for the impossible page %j',
        (page) => {
            expect(parse({ page }).page).toBe(1);
        }
    );

    it('accepts the last page it allows', () => {
        expect(parse({ page: 10_000 }).page).toBe(10_000);
    });

    it.each([['not-a-uuid'], [42], [[CATEGORY_ID]], [null]])('drops the malformed Category %j', (category) => {
        expect(parse({ category }).category).toBe('');
    });

    it.each([[TAG_ID], [[TAG_ID, 'not-a-uuid']], [[42]], [null], [Array.from({ length: SEARCH_TAGS_MAX + 1 }, () => TAG_ID)]])(
        'drops malformed Tags %j',
        (tags) => {
            expect(parse({ tags }).tags).toEqual([]);
        }
    );

    it.each([[42], [null], [['kapusta']], ['x'.repeat(SEARCH_TEXT_MAX_LENGTH + 1)]])('drops the malformed search text %j', (q) => {
        expect(parse({ q }).q).toBe('');
    });

    it('keeps search text of the longest length', () => {
        const q = 'x'.repeat(SEARCH_TEXT_MAX_LENGTH);
        expect(parse({ q }).q).toBe(q);
    });

    it('measures the search text without the spaces around it', () => {
        const q = 'x'.repeat(SEARCH_TEXT_MAX_LENGTH);
        expect(parse({ q: `  ${q}  ` }).q).toBe(q);
    });

    it('ignores unknown parameters', () => {
        expect(parse({ foo: 'bar' })).toEqual(DEFAULT_RECIPE_SEARCH);
    });
});

describe('withKnownChoices', () => {
    const options = { categories: [{ id: CATEGORY_ID, name: 'Polievky' }], tags: [{ id: TAG_ID, name: 'Huby' }] };
    const MISSING_ID = '0193a5e2-7c1d-7000-8000-000000000000';

    it('keeps a search whose Category and Tags all exist', () => {
        const search = { ...DEFAULT_RECIPE_SEARCH, category: CATEGORY_ID, tags: [TAG_ID], page: 2 };
        expect(withKnownChoices(search, options)).toBe(search);
    });

    it('keeps a search with no Category or Tags', () => {
        expect(withKnownChoices(DEFAULT_RECIPE_SEARCH, options)).toBe(DEFAULT_RECIPE_SEARCH);
    });

    it('drops a Category and Tags deleted since, and starts again on page 1', () => {
        const search = { ...DEFAULT_RECIPE_SEARCH, q: 'huby', category: MISSING_ID, tags: [TAG_ID, MISSING_ID], page: 3 };
        expect(withKnownChoices(search, options)).toEqual({ ...DEFAULT_RECIPE_SEARCH, q: 'huby', tags: [TAG_ID] });
    });
});

describe('pageCount', () => {
    it.each([
        [0, 1],
        [1, 1],
        [24, 1],
        [25, 2],
        [48, 2],
        [49, 3]
    ])('fills %i Recipes into %i pages', (total, pages) => {
        expect(pageCount(total)).toBe(pages);
    });
});
