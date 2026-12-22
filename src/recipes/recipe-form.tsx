import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from '@heroicons/react/16/solid';
import { useRouter } from '@tanstack/react-router';
import { Button, Column, Flex, Grid, Modal, Page, Section, useAppForm, type Option } from '@tfilo/tope-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { showOutcome, showToast } from '../components/toast';
import { placeRefusal } from '../form-refusal';
import { SortableHandle } from '../components/sortable/sortable-handle';
import { SortableList } from '../components/sortable/sortable-list';
import { IngredientHeader, IngredientRow } from './ingredient-row';
import { RecipePictures } from './recipe-pictures';
import { namedItemOptions } from '../named-lists/named-item-options';
import { runAction } from '../run-action';
import { RecipeErrorCode, recipeErrorKey, type IngredientPosition } from './recipes.errors';
import { useBackToRecipes } from './recipes-return';
import { createRecipeFn, deleteRecipeFn, relatedRecipeNameFn, searchRelatedRecipesFn, updateRecipeFn } from './recipes.functions';
import {
    DESCRIPTION_MAX_LENGTH,
    INGREDIENT_NAME_MAX_LENGTH,
    INGREDIENTS_MAX,
    METHOD_MAX_LENGTH,
    RECIPE_NAME_MAX_LENGTH,
    recipeFormSchemaFor,
    SECTION_NAME_MAX_LENGTH,
    SECTIONS_MAX,
    SOURCE_MAX_LENGTH,
    SOURCES_MAX,
    type RecipeFormValues
} from './recipes.schema';
import type { RecipeFormOptions, RecipeUnit } from './recipes.server';

/** The field a refusal is about, shown under that field; any other refusal is shown in a toast. */
const fieldOfError = {
    [RecipeErrorCode.CATEGORY_NOT_FOUND]: 'categoryId',
    [RecipeErrorCode.TAG_NOT_FOUND]: 'tagIds',
    [RecipeErrorCode.RELATED_RECIPE_NOT_FOUND]: 'relatedIds',
    [RecipeErrorCode.RELATED_RECIPE_DUPLICATE]: 'relatedIds',
    [RecipeErrorCode.RELATED_RECIPE_SELF]: 'relatedIds'
} as const;

type SectionValues = RecipeFormValues['sections'][number];
type IngredientValues = SectionValues['ingredients'][number];

const EMPTY_INGREDIENT: IngredientValues = { name: '', unitId: '', quantity: '' };
const EMPTY_SECTION: SectionValues = { name: '', ingredients: [], method: '' };

/** A new Recipe's form: everything empty, no Category chosen yet, and one empty Section. */
const EMPTY: RecipeFormValues = {
    name: '',
    description: '',
    servings: '',
    categoryId: '',
    tagIds: [],
    sources: [],
    sections: [EMPTY_SECTION],
    pictureIds: [],
    relatedIds: []
};

/** The Units as Select options, grouped by Unit group; `units` are sorted by Unit group already. */
function toUnitOptions(units: RecipeUnit[]) {
    const groups: { label: string; options: { value: string; label: string }[] }[] = [];
    for (const unit of units) {
        const option = { value: unit.id, label: `${unit.name} (${unit.abbreviation})` };
        const last = groups.at(-1);
        if (last?.label === unit.unitGroupName) {
            last.options.push(option);
        } else {
            groups.push({ label: unit.unitGroupName, options: [option] });
        }
    }
    return groups;
}

/** The form field a refusal about one Ingredient is shown under: its quantity, or its Unit when that is gone. */
function ingredientField(error: string, { section, ingredient }: IngredientPosition) {
    const field = error === RecipeErrorCode.QUANTITY_REQUIRED ? 'quantity' : 'unitId';
    return `sections[${section}].ingredients[${ingredient}].${field}` as const;
}

/**
 * One page of the Recipes the Related recipes autocomplete offers, by name, never `excludeId`, the Recipe being changed.
 * The autocomplete calls it directly rather than through runAction: it shows its own translated error with a retry
 * button when the promise rejects, and ignores one it aborted because the User typed on.
 */
async function searchRelated(
    excludeId: string | undefined,
    q: string,
    page: number,
    pageSize: number,
    signal: AbortSignal
): Promise<{ page: number; hasNextPage: boolean; options: Option[] }> {
    const result = await searchRelatedRecipesFn({ data: { q, page, pageSize, excludeId }, signal });
    if (!result.ok) {
        throw new Error(result.error);
    }
    return {
        page,
        hasNextPage: result.value.hasNextPage,
        options: result.value.options.map(({ id, name }) => ({ value: id, label: name }))
    };
}

/** The name of a picked Related recipe; null once it was deleted, which the autocomplete marks as unavailable. */
async function fetchRelated(id: string, signal?: AbortSignal): Promise<Option | null> {
    const result = await relatedRecipeNameFn({ data: { id }, signal });
    if (!result.ok) {
        throw new Error(result.error);
    }
    return result.value === null ? null : { value: result.value.id, label: result.value.name };
}

/** The Recipe the form changes: its id and its values as the form holds them. */
export type EditedRecipe = { id: string; values: RecipeFormValues };

/**
 * A Creator or an Admin adds a Recipe on its own page, or changes or deletes `recipe`, choosing its Category and Tags
 * from `options`. Once saved, it opens the Recipe; once deleted, or when left, it returns to Recepty.
 */
export function RecipeForm({ options, recipe }: Readonly<{ options: RecipeFormOptions; recipe?: EditedRecipe }>) {
    const { t } = useTranslation();
    const router = useRouter();
    /** Where the page's title and button labels are in the translations. */
    const pageKeys = recipe ? 'recipes.editPage' : 'recipes.createPage';
    /** Back and Cancel return to Recepty as the User left it. */
    const leave = useBackToRecipes();
    const [deleting, setDeleting] = useState(false);
    /** How many pictures are still being uploaded: the Recipe is not saved until they are added. */
    const uploadingPictures = useRef(0);

    /** Deletes the Recipe being changed, as it was saved, and returns to Recepty. */
    const remove = async (edited: EditedRecipe) => {
        const result = await runAction(() => deleteRecipeFn({ data: { id: edited.id } }));
        if (!result.ok) {
            showOutcome('recipe-form', { kind: 'error', message: t(recipeErrorKey(result.error)) });
            // A Recipe someone deleted meanwhile is gone: there is nothing left to change.
            if (result.error === RecipeErrorCode.NOT_FOUND) {
                await leave();
            }
            return;
        }
        showOutcome('recipe-form', { kind: 'success', message: t('recipes.deleted', { name: edited.values.name }) });
        await leave();
    };

    const unitOptions = toUnitOptions(options.units);
    /** A chosen Unit shows only its abbreviation, which fits the narrow field. */
    const abbreviations = new Map(options.units.map((unit) => [unit.id, unit.abbreviation]));

    const form = useAppForm({
        defaultValues: recipe?.values ?? EMPTY,
        validators: {
            onChange: recipeFormSchemaFor(options.units)
        },
        onSubmit: async ({ value, formApi }) => {
            if (uploadingPictures.current > 0) {
                showToast('warning', t('recipes.fields.waitForPictures'), { testId: 'recipe-form-uploading' });
                return;
            }
            const result = await runAction(() =>
                recipe ? updateRecipeFn({ data: { ...value, id: recipe.id } }) : createRecipeFn({ data: value })
            );
            if (!result.ok) {
                placeRefusal(
                    formApi,
                    result.details === undefined
                        ? fieldOfError
                        : { ...fieldOfError, [result.error]: ingredientField(result.error, result.details) },
                    { error: result.error, message: t(recipeErrorKey(result.error)) },
                    { testId: 'recipe-form-error' }
                );
                // A Recipe someone deleted meanwhile cannot be saved again: leave the form for Recepty.
                if (result.error === RecipeErrorCode.NOT_FOUND) {
                    await leave();
                }
                return;
            }
            showToast('success', t(recipe ? 'recipes.updated' : 'recipes.created', { name: value.name.trim() }), {
                testId: 'recipe-form-notice'
            });
            await router.navigate({ to: '/recipes/$recipeId', params: { recipeId: result.value.id } });
        }
    });

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                void form.handleSubmit();
            }}
            noValidate
        >
            <Page
                data-testid='recipe-form'
                title={t(`${pageKeys}.title`)}
                onBack={leave}
            >
                <Grid>
                    <Column colspan={3}>
                        <form.AppField name='name'>
                            {(field) => (
                                <field.Input
                                    data-testid='recipe-name'
                                    label={t('recipes.fields.name')}
                                    autoComplete='off'
                                    maxLength={RECIPE_NAME_MAX_LENGTH}
                                    required
                                />
                            )}
                        </form.AppField>
                    </Column>
                    <Column>
                        <form.AppField name='servings'>
                            {(field) => (
                                <field.Input
                                    data-testid='recipe-servings'
                                    label={t('recipes.fields.servings')}
                                    autoComplete='off'
                                    inputMode='numeric'
                                />
                            )}
                        </form.AppField>
                    </Column>
                    <Column colspan={4}>
                        <form.AppField name='description'>
                            {(field) => (
                                <field.TextArea
                                    data-testid='recipe-description'
                                    label={t('recipes.fields.description')}
                                    rows={3}
                                    maxLength={DESCRIPTION_MAX_LENGTH}
                                />
                            )}
                        </form.AppField>
                        <p className='text-sm text-secondary'>{t('recipes.fields.descriptionHint')}</p>
                    </Column>
                    <Column colspan={2}>
                        <form.AppField name='categoryId'>
                            {(field) => (
                                <field.Select
                                    data-testid='recipe-category'
                                    label={t('recipes.fields.category')}
                                    title={t('recipes.fields.category')}
                                    compact
                                    placeholder={t('recipes.fields.chooseCategory')}
                                    required
                                    options={namedItemOptions(options.categories)}
                                />
                            )}
                        </form.AppField>
                    </Column>
                    <Column colspan={2}>
                        <form.AppField name='tagIds'>
                            {(field) => (
                                <field.Select
                                    data-testid='recipe-tags'
                                    label={t('recipes.fields.tags')}
                                    title={t('recipes.fields.tags')}
                                    multiple
                                    allowEmptyOption
                                    options={namedItemOptions(options.tags)}
                                />
                            )}
                        </form.AppField>
                    </Column>
                    <Column colspan={4}>
                        <form.AppField name='relatedIds'>
                            {(field) => (
                                <field.Autocomplete
                                    data-testid='recipe-related'
                                    label={t('recipes.fields.relatedRecipes')}
                                    multiple
                                    onSearch={(q, page, pageSize, signal) => searchRelated(recipe?.id, q, page, pageSize, signal)}
                                    onFetch={fetchRelated}
                                />
                            )}
                        </form.AppField>
                        <p className='text-sm text-secondary'>{t('recipes.fields.relatedRecipesHint')}</p>
                    </Column>
                </Grid>
                <form.AppField
                    name='sections'
                    mode='array'
                >
                    {(sections) => (
                        <>
                            {sections.state.value.map((_, index) => {
                                const number = index + 1;
                                return (
                                    // A Section has no identity of its own while it is edited: its position is its key.
                                    <Section
                                        key={index}
                                        title={t('recipes.fields.section', { number })}
                                        actions={[
                                            {
                                                icon: ArrowUpIcon,
                                                title: t('recipes.fields.moveSectionUp', { number }),
                                                disabled: index === 0,
                                                onClick: () => sections.moveValue(index, index - 1)
                                            },
                                            {
                                                icon: ArrowDownIcon,
                                                title: t('recipes.fields.moveSectionDown', { number }),
                                                disabled: index === sections.state.value.length - 1,
                                                onClick: () => sections.moveValue(index, index + 1)
                                            },
                                            {
                                                icon: TrashIcon,
                                                title: t('recipes.fields.removeSection', { number }),
                                                onClick: () => sections.removeValue(index)
                                            }
                                        ]}
                                    >
                                        <Grid maxRows={1}>
                                            <Column>
                                                <form.AppField name={`sections[${index}].name`}>
                                                    {(field) => (
                                                        <field.Input
                                                            data-testid={`recipe-section-${index}-name`}
                                                            label={t('recipes.fields.sectionName')}
                                                            autoComplete='off'
                                                            maxLength={SECTION_NAME_MAX_LENGTH}
                                                        />
                                                    )}
                                                </form.AppField>
                                            </Column>
                                        </Grid>
                                        <form.AppField
                                            name={`sections[${index}].ingredients`}
                                            mode='array'
                                        >
                                            {(ingredients) => (
                                                <>
                                                    {ingredients.state.value.length > 0 && (
                                                        <IngredientHeader label={t('recipes.fields.ingredient')} />
                                                    )}
                                                    <SortableList
                                                        count={ingredients.state.value.length}
                                                        onMove={(from, to) => ingredients.moveValue(from, to)}
                                                        announcement={(_, to) =>
                                                            t('recipes.fields.ingredientMoved', {
                                                                position: to + 1,
                                                                count: ingredients.state.value.length
                                                            })
                                                        }
                                                        instructions={t('recipes.fields.moveIngredientInstructions')}
                                                        data-testid={`recipe-section-${index}-ingredient-moved`}
                                                    >
                                                        {(ingredientIndex, sortable) => {
                                                            const prefix = `recipe-section-${index}-ingredient-${ingredientIndex}`;
                                                            const path = `sections[${index}].ingredients[${ingredientIndex}]` as const;
                                                            return (
                                                                <IngredientRow
                                                                    item={sortable.item}
                                                                    handle={
                                                                        <SortableHandle
                                                                            handle={sortable.handle}
                                                                            data-testid={`${prefix}-handle`}
                                                                            label={t('recipes.fields.moveIngredient', {
                                                                                number: ingredientIndex + 1
                                                                            })}
                                                                        />
                                                                    }
                                                                    data-testid={`${prefix}-remove`}
                                                                    removeLabel={t('recipes.fields.removeIngredient', {
                                                                        number: ingredientIndex + 1
                                                                    })}
                                                                    onRemove={() => ingredients.removeValue(ingredientIndex)}
                                                                    name={
                                                                        <form.AppField name={`${path}.name`}>
                                                                            {(field) => (
                                                                                <field.Input
                                                                                    data-testid={`${prefix}-name`}
                                                                                    aria-label={t('recipes.fields.ingredientName')}
                                                                                    placeholder={t('recipes.fields.ingredientName')}
                                                                                    autoComplete='off'
                                                                                    maxLength={INGREDIENT_NAME_MAX_LENGTH}
                                                                                />
                                                                            )}
                                                                        </form.AppField>
                                                                    }
                                                                    quantity={
                                                                        <form.AppField name={`${path}.quantity`}>
                                                                            {(field) => (
                                                                                <field.Input
                                                                                    data-testid={`${prefix}-quantity`}
                                                                                    aria-label={t('recipes.fields.quantity')}
                                                                                    placeholder={t('recipes.fields.quantity')}
                                                                                    autoComplete='off'
                                                                                    inputMode='decimal'
                                                                                />
                                                                            )}
                                                                        </form.AppField>
                                                                    }
                                                                    unit={
                                                                        <form.AppField name={`${path}.unitId`}>
                                                                            {(field) => (
                                                                                <field.Select
                                                                                    data-testid={`${prefix}-unit`}
                                                                                    aria-label={t('recipes.fields.unit')}
                                                                                    title={t('recipes.fields.unit')}
                                                                                    compact
                                                                                    placeholder={t('recipes.fields.unit')}
                                                                                    getSelectedLabel={(option) =>
                                                                                        abbreviations.get(option.value) ?? option.label
                                                                                    }
                                                                                    options={unitOptions}
                                                                                />
                                                                            )}
                                                                        </form.AppField>
                                                                    }
                                                                />
                                                            );
                                                        }}
                                                    </SortableList>
                                                    <Flex>
                                                        <Button
                                                            data-testid={`recipe-section-${index}-add-ingredient`}
                                                            icon={PlusIcon}
                                                            variant='outline'
                                                            disabled={ingredients.state.value.length >= INGREDIENTS_MAX}
                                                            onClick={() => ingredients.pushValue(EMPTY_INGREDIENT)}
                                                        >
                                                            {t('recipes.fields.addIngredient')}
                                                        </Button>
                                                    </Flex>
                                                </>
                                            )}
                                        </form.AppField>
                                        <Grid maxRows={1}>
                                            <Column>
                                                <form.AppField name={`sections[${index}].method`}>
                                                    {(field) => (
                                                        <field.TextArea
                                                            data-testid={`recipe-section-${index}-method`}
                                                            label={t('recipes.fields.sectionMethod')}
                                                            rows={10}
                                                            maxLength={METHOD_MAX_LENGTH}
                                                        />
                                                    )}
                                                </form.AppField>
                                            </Column>
                                        </Grid>
                                    </Section>
                                );
                            })}
                            <Flex>
                                <Button
                                    data-testid='recipe-add-section'
                                    icon={PlusIcon}
                                    variant='outline'
                                    disabled={sections.state.value.length >= SECTIONS_MAX}
                                    onClick={() => sections.pushValue(EMPTY_SECTION)}
                                >
                                    {t('recipes.fields.addSection')}
                                </Button>
                            </Flex>
                        </>
                    )}
                </form.AppField>
                <Section title={t('recipes.fields.pictures')}>
                    <form.AppField
                        name='pictureIds'
                        mode='array'
                    >
                        {(pictures) => (
                            <RecipePictures
                                pictureIds={pictures.state.value}
                                currentCount={() => form.getFieldValue('pictureIds').length}
                                onAdd={(pictureId) => pictures.pushValue(pictureId)}
                                onMove={(from, to) => pictures.moveValue(from, to)}
                                onRemove={(index) => pictures.removeValue(index)}
                                onUploading={(count) => {
                                    uploadingPictures.current = count;
                                }}
                            />
                        )}
                    </form.AppField>
                </Section>
                <Section title={t('recipes.fields.sources')}>
                    <form.AppField
                        name='sources'
                        mode='array'
                    >
                        {(sources) => (
                            <>
                                {sources.state.value.length > 0 && (
                                    <Grid maxRows={1}>
                                        {sources.state.value.map((_, index) => (
                                            // A Source has no identity of its own: its position is its key.
                                            <Column key={index}>
                                                <form.AppField name={`sources[${index}]`}>
                                                    {(field) => (
                                                        <field.Input
                                                            data-testid={`recipe-source-${index}`}
                                                            label={t('recipes.fields.source', { number: index + 1 })}
                                                            autoComplete='off'
                                                            maxLength={SOURCE_MAX_LENGTH}
                                                            required
                                                            endAction={{
                                                                icon: TrashIcon,
                                                                title: t('recipes.fields.removeSource', { number: index + 1 }),
                                                                onClick: () => sources.removeValue(index)
                                                            }}
                                                        />
                                                    )}
                                                </form.AppField>
                                            </Column>
                                        ))}
                                    </Grid>
                                )}
                                <Flex>
                                    <Button
                                        data-testid='recipe-add-source'
                                        icon={PlusIcon}
                                        variant='outline'
                                        disabled={sources.state.value.length >= SOURCES_MAX}
                                        onClick={() => sources.pushValue('')}
                                    >
                                        {t('recipes.fields.addSource')}
                                    </Button>
                                </Flex>
                            </>
                        )}
                    </form.AppField>
                </Section>
                <Flex>
                    <form.AppForm>
                        <form.SubscribeButton data-testid='recipe-submit'>{t(`${pageKeys}.submit`)}</form.SubscribeButton>
                    </form.AppForm>
                    {recipe && (
                        <Button
                            data-testid='recipe-delete'
                            variant='danger'
                            onClick={() => setDeleting(true)}
                        >
                            {t('recipes.editPage.delete')}
                        </Button>
                    )}
                    <Button
                        data-testid='recipe-cancel'
                        variant='outline'
                        onClick={leave}
                    >
                        {t(`${pageKeys}.cancel`)}
                    </Button>
                </Flex>
                {recipe && (
                    <Modal
                        data-testid='recipe-delete-modal'
                        openModal={deleting}
                        variant='danger'
                        title={t('recipes.deleteModal.title')}
                        body={t('recipes.deleteModal.body', { name: recipe.values.name })}
                        confirmLabel={t('recipes.deleteModal.confirm')}
                        onClose={async (confirm) => {
                            setDeleting(false);
                            if (confirm) {
                                await remove(recipe);
                            }
                        }}
                    />
                )}
            </Page>
        </form>
    );
}
