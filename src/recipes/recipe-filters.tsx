// The search box, filters and sort above the Recipes on Recepty. What they show always follows the address: a choice
// navigates, and going back or forward puts the earlier choices back in the fields.
import { MagnifyingGlassIcon } from '@heroicons/react/16/solid';
import { Column, Grid, useAppForm } from '@tfilo/tope-ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { namedItemOptions } from '../named-lists/named-item-options';
import { RECIPE_SORTS, SEARCH_TEXT_MAX_LENGTH, SORT_ORDERS, type RecipeSearch } from './recipe-search.schema';
import type { RecipeFilterOptions } from './recipes.server';

/** What the fields hold: the search without its page, which a new search always starts again from. */
type FilterValues = Omit<RecipeSearch, 'page'>;

type RecipeFiltersProps = Readonly<{
    search: RecipeSearch;
    options: RecipeFilterOptions;
    /** Shows the first page of Recepty for the new values. */
    onSearch: (values: FilterValues) => void;
}>;

/**
 * The fields for `search`. The text is searched for on Enter or with the search button; every other choice applies at
 * once.
 */
export function RecipeFilters({ search, options, onSearch }: RecipeFiltersProps) {
    const { t } = useTranslation();
    const { q, category, tags, sort, order } = search;
    const values: FilterValues = { q, category, tags, sort, order };
    const form = useAppForm({
        defaultValues: values,
        onSubmit: ({ value }) => onSearch(value)
    });

    // Back and forward change the address without this form: show what it now says. The values as text are the
    // effect's dependency, since `values` is a new object on every render.
    const key = JSON.stringify(values);
    useEffect(() => {
        form.reset(JSON.parse(key) as FilterValues);
    }, [form, key]);

    const submit = () => void form.handleSubmit();
    const submitOnChange = { onChange: submit };

    return (
        <form
            data-testid='recipes-filters'
            onSubmit={(event) => {
                event.preventDefault();
                submit();
            }}
            noValidate
        >
            <Grid>
                <Column>
                    <form.AppField name='q'>
                        {(field) => (
                            <field.Input
                                data-testid='recipes-search'
                                type='search'
                                label={t('recipes.search.text')}
                                maxLength={SEARCH_TEXT_MAX_LENGTH}
                                endAction={{
                                    icon: MagnifyingGlassIcon,
                                    title: t('recipes.search.submit'),
                                    onClick: submit
                                }}
                            />
                        )}
                    </form.AppField>
                    <p className='text-sm text-secondary'>{t('recipes.search.textHint')}</p>
                </Column>
                <Column>
                    <form.AppField
                        name='category'
                        listeners={submitOnChange}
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
                        listeners={submitOnChange}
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
                    <p className='text-sm text-secondary'>{t('recipes.search.tagsHint')}</p>
                </Column>
                <Column>
                    <Grid maxRows={2}>
                        <Column>
                            <form.AppField
                                name='sort'
                                listeners={submitOnChange}
                            >
                                {(field) => (
                                    <field.Select
                                        data-testid='recipes-sort'
                                        label={t('recipes.search.sort')}
                                        compact
                                        options={RECIPE_SORTS.map((sort) => ({ value: sort, label: t(`recipes.search.sorts.${sort}`) }))}
                                    />
                                )}
                            </form.AppField>
                        </Column>
                        <Column>
                            <form.AppField
                                name='order'
                                listeners={submitOnChange}
                            >
                                {(field) => (
                                    <field.Select
                                        data-testid='recipes-order'
                                        label={t('recipes.search.order')}
                                        compact
                                        options={SORT_ORDERS.map((order) => ({ value: order, label: t(`recipes.search.orders.${order}`) }))}
                                    />
                                )}
                            </form.AppField>
                        </Column>
                    </Grid>
                </Column>
            </Grid>
        </form>
    );
}
