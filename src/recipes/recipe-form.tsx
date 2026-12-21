import { PlusIcon, TrashIcon } from '@heroicons/react/16/solid';
import { useRouter } from '@tanstack/react-router';
import { Button, Column, Flex, Grid, Page, Section, useAppForm } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { showToast } from '../components/toast';
import { placeRefusal } from '../form-refusal';
import type { NamedItem } from '../named-lists/named-list.server';
import { runAction } from '../run-action';
import { RecipeErrorCode, recipeErrorKey } from './recipes.errors';
import { createRecipeFn } from './recipes.functions';
import {
    DESCRIPTION_MAX_LENGTH,
    METHOD_MAX_LENGTH,
    RECIPE_NAME_MAX_LENGTH,
    recipeFormSchema,
    SOURCE_MAX_LENGTH,
    SOURCES_MAX,
    type RecipeFormValues
} from './recipes.schema';
import type { RecipeFormOptions } from './recipes.server';

/** The field a refusal is about, shown under that field; any other refusal is shown in a toast. */
const fieldOfError = {
    [RecipeErrorCode.CATEGORY_NOT_FOUND]: 'categoryId',
    [RecipeErrorCode.TAG_NOT_FOUND]: 'tagIds'
} as const;

/** A new Recipe's form: everything empty, no Category chosen yet. */
const EMPTY: RecipeFormValues = { name: '', description: '', servings: '', categoryId: '', tagIds: [], method: '', sources: [] };

const toOptions = (items: NamedItem[]) => items.map(({ id, name }) => ({ value: id, label: name }));

/**
 * A Creator or an Admin adds a Recipe on its own page, choosing its Category and Tags from `options`. Once saved, it
 * opens the Recipe.
 */
export function RecipeForm({ options }: Readonly<{ options: RecipeFormOptions }>) {
    const { t } = useTranslation();
    const router = useRouter();

    const form = useAppForm({
        defaultValues: EMPTY,
        validators: {
            onChange: recipeFormSchema
        },
        onSubmit: async ({ value, formApi }) => {
            const result = await runAction(() => createRecipeFn({ data: value }));
            if (!result.ok) {
                placeRefusal(
                    formApi,
                    fieldOfError,
                    { error: result.error, message: t(recipeErrorKey(result.error)) },
                    { testId: 'recipe-form-error' }
                );
                return;
            }
            showToast('success', t('recipes.created', { name: value.name.trim() }), { testId: 'recipe-form-notice' });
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
                title={t('recipes.createPage.title')}
                onBack={() => router.navigate({ to: '/' })}
            >
                <Grid maxRows={2}>
                    <Column>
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
                    <Column colspan={2}>
                        <form.AppField name='description'>
                            {(field) => (
                                <field.Input
                                    data-testid='recipe-description'
                                    label={t('recipes.fields.description')}
                                    autoComplete='off'
                                    maxLength={DESCRIPTION_MAX_LENGTH}
                                />
                            )}
                        </form.AppField>
                        <p className='text-sm text-secondary'>{t('recipes.fields.descriptionHint')}</p>
                    </Column>
                    <Column>
                        <form.AppField name='categoryId'>
                            {(field) => (
                                <field.Select
                                    data-testid='recipe-category'
                                    label={t('recipes.fields.category')}
                                    title={t('recipes.fields.category')}
                                    compact
                                    placeholder={t('recipes.fields.chooseCategory')}
                                    required
                                    options={toOptions(options.categories)}
                                />
                            )}
                        </form.AppField>
                    </Column>
                    <Column>
                        <form.AppField name='tagIds'>
                            {(field) => (
                                <field.Select
                                    data-testid='recipe-tags'
                                    label={t('recipes.fields.tags')}
                                    title={t('recipes.fields.tags')}
                                    multiple
                                    allowEmptyOption
                                    options={toOptions(options.tags)}
                                />
                            )}
                        </form.AppField>
                    </Column>
                    <Column colspan={2}>
                        <form.AppField name='method'>
                            {(field) => (
                                <field.TextArea
                                    data-testid='recipe-method'
                                    label={t('recipes.fields.method')}
                                    rows={10}
                                    maxLength={METHOD_MAX_LENGTH}
                                />
                            )}
                        </form.AppField>
                    </Column>
                </Grid>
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
                        <form.SubscribeButton data-testid='recipe-submit'>{t('recipes.createPage.submit')}</form.SubscribeButton>
                    </form.AppForm>
                    <Button
                        data-testid='recipe-cancel'
                        variant='outline'
                        onClick={() => router.navigate({ to: '/' })}
                    >
                        {t('recipes.createPage.cancel')}
                    </Button>
                </Flex>
            </Page>
        </form>
    );
}
