// The search box, sort and filters above the Recipes on Recepty. What they show always follows the address: a choice
// navigates, and going back or forward puts the earlier choices back in the fields.
import { ArrowsUpDownIcon, BarsArrowDownIcon, BarsArrowUpIcon, FunnelIcon, MagnifyingGlassIcon } from '@heroicons/react/16/solid';
import { Button, Column, Dropdown, Grid, useAppForm } from '@tfilo/tope-ui';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { namedItemOptions } from '../named-lists/named-item-options';
import { RECIPE_SORTS, SEARCH_TEXT_MAX_LENGTH, type RecipeSearch, type RecipeSort, type SortOrder } from './recipe-search.schema';
import type { RecipeFilterOptions } from './recipes.server';

/** How long the search waits after the last key typed before it searches. */
const TYPING_DEBOUNCE_MS = 300;

/** What the fields hold: the search without its page, which a new search always starts again from. */
type FilterValues = Omit<RecipeSearch, 'page'>;

type RecipeFiltersProps = Readonly<{
    search: RecipeSearch;
    options: RecipeFilterOptions;
    /** Shows the first page of Recepty for the new values. */
    onSearch: (values: FilterValues) => void;
}>;

/**
 * The fields for `search`: on the first line the search text, then icon-only buttons that show or hide the Category and
 * Tags below, choose the sort, and switch its direction. The Category and Tags are hidden until shown, unless the
 * address already chooses some. The text is searched for while typing, once the User pauses, and at once on Enter or
 * with the search button; every other choice applies at once.
 */
export function RecipeFilters({ search, options, onSearch }: RecipeFiltersProps) {
    const { t } = useTranslation();
    const { q, category, tags, sort, order } = search;
    // As text, the values are a stable dependency for the effect below: `search` is a new object on every navigation.
    const shown = JSON.stringify({ q, category, tags, sort, order } satisfies FilterValues);
    // The values this form last searched for, so a search it started itself does not reset what the User is typing.
    const searched = useRef(shown);
    const filtersId = useId();
    const choosesFilters = category !== '' || tags.length > 0;
    const [filtersOpen, setFiltersOpen] = useState(choosesFilters);
    // The search this form last started, and the one last shown, to tell back and forward from the User's own choices.
    const [ownSearch, setOwnSearch] = useState(shown);
    const [seenSearch, setSeenSearch] = useState(shown);
    if (shown !== seenSearch) {
        setSeenSearch(shown);
        // Back or forward to a list with a Category or Tags shows them.
        if (shown !== ownSearch && choosesFilters) {
            setFiltersOpen(true);
        }
    }
    const form = useAppForm({
        defaultValues: JSON.parse(shown) as FilterValues,
        onSubmit: ({ value }) => {
            // The address keeps the text without the spaces around it.
            const next = { ...value, q: value.q.trim() };
            const key = JSON.stringify(next);
            if (key !== searched.current) {
                searched.current = key;
                setOwnSearch(key);
                onSearch(next);
            }
        }
    });

    // Back and forward change the address without this form: show what it now says.
    useEffect(() => {
        if (shown !== searched.current) {
            searched.current = shown;
            form.reset(JSON.parse(shown) as FilterValues);
        }
    }, [form, shown]);

    const submit = () => void form.handleSubmit();
    const chooseSort = (value: RecipeSort) => {
        form.setFieldValue('sort', value);
        submit();
    };
    const chooseOrder = (value: SortOrder) => {
        form.setFieldValue('order', value);
        submit();
    };
    const sortLabel = (value: RecipeSort) => t(`recipes.search.sorts.${value}`);
    const orderLabel = (value: SortOrder) => t(`recipes.search.orders.${value}`);

    return (
        <form
            data-testid='recipes-filters'
            onSubmit={(event) => {
                event.preventDefault();
                submit();
            }}
            noValidate
        >
            <div className='flex items-end gap-md'>
                <div className='min-w-none grow [&_input]:min-w-none'>
                    <form.AppField
                        name='q'
                        listeners={{ onChange: submit, onChangeDebounceMs: TYPING_DEBOUNCE_MS }}
                    >
                        {(field) => (
                            <field.Input
                                data-testid='recipes-search'
                                type='search'
                                aria-label={t('recipes.search.text')}
                                placeholder={t('recipes.search.placeholder')}
                                maxLength={SEARCH_TEXT_MAX_LENGTH}
                                endAction={{ icon: MagnifyingGlassIcon, title: t('recipes.search.submit'), onClick: submit }}
                            />
                        )}
                    </form.AppField>
                </div>
                <div className='shrink-0'>
                    <Button
                        data-testid='recipes-filters-toggle'
                        icon={FunnelIcon}
                        showChildren={false}
                        aria-expanded={filtersOpen}
                        aria-controls={filtersId}
                        onClick={() => setFiltersOpen((open) => !open)}
                    >
                        {t(filtersOpen ? 'recipes.search.hideFilters' : 'recipes.search.showFilters')}
                    </Button>
                </div>
                <div className='shrink-0'>
                    <Dropdown
                        data-testid='recipes-sort'
                        showChevron={false}
                        buttonProps={{
                            icon: ArrowsUpDownIcon,
                            showChildren: false,
                            variant: 'primary',
                            title: t('recipes.search.sortBy', { sort: sortLabel(sort) })
                        }}
                        options={RECIPE_SORTS.map((value) => ({
                            label: sortLabel(value),
                            active: value === sort,
                            onClick: () => chooseSort(value)
                        }))}
                    />
                </div>
                <div className='shrink-0'>
                    {/* Only two directions, so one button switches between them; its icon shows the current one. */}
                    <Button
                        data-testid='recipes-order'
                        icon={order === 'asc' ? BarsArrowUpIcon : BarsArrowDownIcon}
                        showChildren={false}
                        onClick={() => chooseOrder(order === 'asc' ? 'desc' : 'asc')}
                    >
                        {t('recipes.search.orderBy', { order: orderLabel(order) })}
                    </Button>
                </div>
            </div>
            {/* Grows from no height to its own, and back: the row's height animates from 0fr to 1fr. Hidden, it is also
                invisible, so its fields cannot be focused; visibility switches at the start of opening and the end of closing. */}
            <div
                id={filtersId}
                data-testid='recipes-filters-panel'
                className={`grid transition-[grid-template-rows,visibility] duration-300 ease-in-out motion-reduce:transition-none ${
                    filtersOpen ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'
                }`}
            >
                {/* The padding, pulled back out at the sides, keeps the fields' focus rings inside the clipped area. */}
                <div className='-mx-sm min-h-none overflow-hidden'>
                    <div className='px-sm pt-md pb-sm'>
                        <Grid maxRows={2}>
                            <Column>
                                <form.AppField
                                    name='category'
                                    listeners={{ onChange: submit }}
                                >
                                    {(field) => (
                                        <field.Select
                                            data-testid='recipes-category'
                                            label={t('recipes.search.category')}
                                            compact
                                            allowEmptyOption
                                            placeholder={t('recipes.search.allCategories')}
                                            options={namedItemOptions(options.categories)}
                                        />
                                    )}
                                </form.AppField>
                            </Column>
                            <Column>
                                <form.AppField
                                    name='tags'
                                    listeners={{ onChange: submit }}
                                >
                                    {(field) => (
                                        <field.Select
                                            data-testid='recipes-tags'
                                            label={t('recipes.search.tags')}
                                            title={t('recipes.search.tags')}
                                            multiple
                                            allowEmptyOption
                                            options={namedItemOptions(options.tags)}
                                        />
                                    )}
                                </form.AppField>
                            </Column>
                        </Grid>
                    </div>
                </div>
            </div>
        </form>
    );
}
