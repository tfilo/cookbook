/* eslint-disable react-refresh/only-export-components */
import { useSelector } from '@tanstack/react-form';
import { createFileRoute } from '@tanstack/react-router';
import { Flex, List, Notice, Page, Section, useAppForm } from '@tfilo/tope-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../../../date-time-format';
import { recipeErrorKey } from '../../../recipes/recipes.errors';
import { getRecipeFn } from '../../../recipes/recipes.functions';
import { loadForRecipeId } from '../../../recipes/load-for-recipe-id';
import type { RecipeContent, RecipeDetail, SectionDetail } from '../../../recipes/recipes.server';
import { formatQuantity, ingredientLine } from '../../../recipes/ingredient-line';
import { isPageScalable, pageGallery, pageSources } from '../../../recipes/recipe-page';
import { isScaleEntry, relatedScale, SCALE_MAX, SCALE_MIN, type Scale } from '../../../recipes/recipe-scale';
import { PictureLightbox } from '../../../recipes/picture-lightbox';
import { pictureUrl } from '../../../recipes/pictures.schema';
import { useBackToRecipes } from '../../../recipes/recipes-return';
import { sourceLink } from '../../../recipes/source-link';
import { runAction } from '../../../run-action';

// A Recipe's page, for every User. Its short description, Category and Tags are shown only on its card on Recepty, and
// those of its Related recipes nowhere on it.
// Those who may change or delete it do so in the form its card's pencil button opens on Recepty.
export const Route = createFileRoute('/_authenticated/recipes/$recipeId')({
    loader: ({ params }) => loadForRecipeId(params.recipeId, (id) => runAction(() => getRecipeFn({ data: { id } }))),
    component: RecipePage
});

function RecipePage() {
    const { t } = useTranslation();
    const recipe = Route.useLoaderData();
    // Back returns to Recepty as the User left it.
    const back = useBackToRecipes();

    if (!recipe.ok) {
        return (
            <Page
                data-testid='recipe'
                onBack={back}
            >
                <Notice
                    variant='danger'
                    data-testid='recipe-load-error'
                >
                    {t(recipeErrorKey(recipe.error))}
                </Notice>
            </Page>
        );
    }
    return (
        <RecipeView
            recipe={recipe.value}
            onBack={back}
        />
    );
}

/**
 * The Recipe's name, the portions it is cooked for (or a multiplier when it has no Servings), its Sections, then each
 * Related recipe in full with who added and last changed it, then all their Pictures in one gallery, all their Sources
 * merged and, last, who added the Recipe and who last changed it, and when.
 */
function RecipeView({ recipe, onBack }: Readonly<{ recipe: RecipeDetail; onBack: () => void }>) {
    const { t } = useTranslation();
    // The Picture shown full screen, or null while the lightbox is closed.
    const [shownPicture, setShownPicture] = useState<number | null>(null);
    // The small Picture clicked to open the lightbox gets focus back when it closes.
    const openedFrom = useRef<HTMLButtonElement | null>(null);
    // The portions cooked, or the multiplier, as typed. It only changes what is shown; nothing is saved.
    const scaleForm = useAppForm({ defaultValues: { entered: (recipe.servings ?? 1) as number | null } });
    const entered = useSelector(scaleForm.store, (state) => state.values.entered);
    // While what is typed is not valid, the quantities are shown as saved.
    const scale: Scale | undefined = isScaleEntry(entered) ? { servings: recipe.servings, entered } : undefined;
    const pictures = pageGallery(recipe);
    // Each Picture is named after the Recipe it is of, a Related recipe's too.
    const pictureNames = pictures.map(({ recipeName, number }) => t('recipes.detail.picture', { number, name: recipeName }));
    const sources = pageSources(recipe);

    return (
        <Page
            data-testid='recipe'
            title={recipe.name}
            onBack={onBack}
        >
            {/* Only a page with a quantity to recalculate offers scaling. */}
            {isPageScalable(recipe) && (
                // The one field whose label is beside it, not above (CODING_STANDARDS.md): a narrow input for a short number.
                <div className='flex items-baseline gap-md'>
                    <label
                        htmlFor='recipe-scale'
                        data-testid='recipe-scale_label'
                    >
                        {t(recipe.servings === null ? 'recipes.detail.multiplier' : 'recipes.detail.portions')}
                    </label>
                    {/* tope-ui inputs are 100 px wide at least; the short error runs past the input on one line. */}
                    <div className='w-[90px] [&_input]:min-w-none **:[[role=alert]]:whitespace-nowrap'>
                        <scaleForm.AppField
                            name='entered'
                            validators={{
                                onChange: ({ value }) =>
                                    isScaleEntry(value)
                                        ? undefined
                                        : t('validation.scale.invalid', {
                                              min: formatQuantity(String(SCALE_MIN)),
                                              max: formatQuantity(String(SCALE_MAX))
                                          })
                            }}
                        >
                            {(field) => (
                                <field.Input
                                    id='recipe-scale'
                                    data-testid='recipe-scale'
                                    type='number'
                                    // The arrows add or take away one portion; decimals, such as 1,5, can still be typed.
                                    // No `min`: the browser would count steps from it (0,1, 1,1, 2,1…). The validator checks it.
                                    step={1}
                                    max={SCALE_MAX}
                                />
                            )}
                        </scaleForm.AppField>
                    </div>
                </div>
            )}
            <RecipeSections
                sections={recipe.sections}
                scale={scale}
                testId='recipe'
            />
            {recipe.related.map((related, index) => (
                // Related recipes are shown in their saved order, which does not change on this page.
                <RelatedRecipe
                    key={related.id}
                    recipe={related}
                    scale={relatedScale(scale, related.servings)}
                    testId={`recipe-related-${index}`}
                />
            ))}
            {pictures.length > 0 && (
                <Section
                    title={t('recipes.detail.pictures')}
                    hasBorder={false}
                >
                    <div
                        data-testid='recipe-pictures'
                        className='grid grid-cols-2 gap-xl tablet:grid-cols-4'
                    >
                        {pictures.map(({ id: pictureId }, index) => (
                            // Each small Picture opens the lightbox at it.
                            <button
                                key={pictureId}
                                type='button'
                                data-testid={`recipe-picture-${index}`}
                                onClick={(event) => {
                                    openedFrom.current = event.currentTarget;
                                    setShownPicture(index);
                                }}
                                className='cursor-zoom-in'
                            >
                                <img
                                    src={pictureUrl(pictureId, 'small')}
                                    alt={pictureNames[index]}
                                    className='aspect-4/3 w-full rounded-md object-cover'
                                />
                            </button>
                        ))}
                    </div>
                    <PictureLightbox
                        pictureIds={pictures.map((picture) => picture.id)}
                        title={t('recipes.lightbox.title', { name: recipe.name })}
                        pictureNames={pictureNames}
                        index={shownPicture}
                        onIndexChange={setShownPicture}
                        onClose={() => {
                            setShownPicture(null);
                            openedFrom.current?.focus();
                        }}
                    />
                </Section>
            )}
            {sources.length > 0 && (
                <Section
                    title={t('recipes.detail.sources')}
                    hasBorder={false}
                >
                    <List
                        data-testid='recipe-sources'
                        items={sources.map((source, index) => (
                            // A Source has no identity of its own: its position is its key.
                            <SourceText
                                key={index}
                                source={source}
                                testId={`recipe-source-${index}`}
                            />
                        ))}
                    />
                </Section>
            )}
            <AuthorAndEditor
                recipe={recipe}
                testId='recipe'
            />
        </Page>
    );
}

/** The heading levels of a Recipe's Sections and of the headings inside them: lower within a Related recipe. */
type HeadingLevels = { section: 'h2' | 'h3'; sub: 'h3' | 'h4' };

/**
 * A Recipe's Sections in their order, each with its Ingredients, scaled by `scale` when given, and its Method. A Section
 * without a name has no title. Test ids start with `testId`.
 */
function RecipeSections({
    sections,
    scale,
    testId,
    levels = { section: 'h2', sub: 'h3' }
}: Readonly<{ sections: SectionDetail[]; scale: Scale | undefined; testId: string; levels?: HeadingLevels }>) {
    const { t } = useTranslation();
    return sections.map((section, index) => (
        // Sections are shown in their saved order, which does not change on this page.
        <Section
            key={index}
            // A Section without a name has no title.
            title={section.name ?? undefined}
            titleType={levels.section}
            hasBorder={false}
        >
            {section.ingredients.length > 0 && (
                <>
                    <SubHeading level={levels.sub}>{t('recipes.detail.ingredients')}</SubHeading>
                    <List
                        data-testid={`${testId}-section-${index}-ingredients`}
                        items={section.ingredients.map((ingredient) => ingredientLine(ingredient, scale))}
                    />
                </>
            )}
            {section.method !== null && (
                <>
                    <SubHeading level={levels.sub}>{t('recipes.detail.method')}</SubHeading>
                    {/* Kept exactly as typed: line breaks and empty lines included. */}
                    <p
                        data-testid={`${testId}-section-${index}-method`}
                        className='wrap-anywhere whitespace-pre-wrap'
                    >
                        {section.method}
                    </p>
                </>
            )}
        </Section>
    ));
}

/**
 * A Related recipe in full, with no link to its own page: its name, its Sections scaled by `scale` and who added and
 * last changed it. Its Pictures and Sources are shown with the main Recipe's.
 */
function RelatedRecipe({ recipe, scale, testId }: Readonly<{ recipe: RecipeContent; scale: Scale | undefined; testId: string }>) {
    return (
        <div data-testid={testId}>
            {/* Bordered, unlike the page's other Sections, so it reads as a Recipe of its own within this one. */}
            <Section title={recipe.name}>
                <RecipeSections
                    sections={recipe.sections}
                    scale={scale}
                    testId={testId}
                    levels={{ section: 'h3', sub: 'h4' }}
                />
                <AuthorAndEditor
                    recipe={recipe}
                    testId={testId}
                />
            </Section>
        </div>
    );
}

/** Who added the Recipe and who last changed it ("Pridal" and "Upravil"), and when. */
function AuthorAndEditor({ recipe, testId }: Readonly<{ recipe: RecipeContent; testId: string }>) {
    const { t } = useTranslation();
    return (
        <Flex
            direction='row'
            gap='md'
            justify='between'
        >
            <p data-testid={`${testId}-author`}>
                <span className='text-secondary'>{t('recipes.detail.author')}: </span>
                {t('recipes.detail.byAt', { username: recipe.author, dateTime: formatDateTime(recipe.createdAt) })}
            </p>
            <p data-testid={`${testId}-editor`}>
                <span className='text-secondary'>{t('recipes.detail.editor')}: </span>
                {t('recipes.detail.byAt', { username: recipe.editor, dateTime: formatDateTime(recipe.updatedAt) })}
            </p>
        </Flex>
    );
}

/** A heading inside a Section, bold and the size of normal text. */
function SubHeading({ level: Heading, children }: Readonly<{ level: 'h3' | 'h4'; children: string }>) {
    return <Heading className='font-bold'>{children}</Heading>;
}

/** A Source: a link opening in a new tab when it is a web address (sourceLink), otherwise plain text. */
function SourceText({ source, testId }: Readonly<{ source: string; testId: string }>) {
    const href = sourceLink(source);
    if (href === null) {
        return (
            <span
                data-testid={testId}
                className='wrap-anywhere'
            >
                {source}
            </span>
        );
    }
    return (
        <a
            data-testid={testId}
            href={href}
            target='_blank'
            rel='noopener noreferrer'
            className='wrap-anywhere text-primary underline'
        >
            {source}
        </a>
    );
}
