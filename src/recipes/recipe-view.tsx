// A Recipe's page, for every User. Its short description, Category and Tags are shown only on its card on Recepty, and
// those of its Related recipes nowhere on it.
import { Flex, List, Page, Section } from '@tfilo/tope-ui';
import { BookmarkIcon, BookmarkSlashIcon, MoonIcon, PrinterIcon, SunIcon } from '@heroicons/react/16/solid';
import { useTranslation } from 'react-i18next';
import { showToast } from '../components/toast';
import { formatDateTime } from '../date-time-format';
import { ingredientLine } from './ingredient-line';
import { useKeepDisplayOn } from './keep-display-on';
import { RecipeGallery } from './recipe-gallery';
import { pageSources } from './recipe-page';
import { relatedScale, type Scale } from './recipe-scale';
import { useScaleField } from './recipe-scale-field';
import type { RecipeContent, RecipeDetail, SectionDetail } from './recipes.server';
import { sourceLink } from './source-link';
import { useRecipeBookmark } from './use-recipe-bookmark';

/**
 * The Recipe's name, the portions it is cooked for (or a multiplier when it has no Servings), its Sections, then each
 * Related recipe in full with who added and last changed it, then all their Pictures in one gallery, all their Sources
 * merged and, last, who added the Recipe and who last changed it, and when. The button in its title bookmarks the Recipe,
 * which then opens with the portions and the scroll position it was left with. Another button prints the page, and one keeps
 * the display on while the User cooks, where the browser can.
 *
 * Give it the Recipe's id as its `key`: the portions entered for one Recipe must not stay for the next.
 */
export function RecipeView({ recipe, onBack }: Readonly<{ recipe: RecipeDetail; onBack: () => void }>) {
    const { t } = useTranslation();
    const bookmark = useRecipeBookmark(recipe.id);
    const display = useKeepDisplayOn();
    const { scale, scaleField, typed } = useScaleField(recipe, { remembered: bookmark.remembered, onEnter: bookmark.rememberEntry });
    const sources = pageSources(recipe);

    return (
        // How it is printed: styles.css.
        <div data-print-recipe>
            <Page
                data-testid='recipe'
                title={recipe.name}
                onBack={onBack}
                actions={[
                    {
                        label: t('recipes.detail.print'),
                        icon: PrinterIcon,
                        variant: 'transparent',
                        showChildren: false,
                        onClick: () => window.print()
                    },
                    {
                        label: t(bookmark.bookmarked ? 'recipes.bookmarks.remove' : 'recipes.bookmarks.add'),
                        icon: bookmark.bookmarked ? BookmarkSlashIcon : BookmarkIcon,
                        variant: 'transparent',
                        showChildren: false,
                        onClick: () => (bookmark.bookmarked ? bookmark.remove() : bookmark.add(typed))
                    },
                    ...(display.supported
                        ? [
                              {
                                  label: t(display.on ? 'recipes.display.allowOff' : 'recipes.display.keepOn'),
                                  icon: display.on ? MoonIcon : SunIcon,
                                  variant: 'transparent' as const,
                                  showChildren: false,
                                  onClick: () =>
                                      display.on
                                          ? display.turnOff()
                                          : display.turnOn(() =>
                                                showToast('error', t('recipes.display.failed'), { testId: 'recipe-display-error' })
                                            )
                              }
                          ]
                        : [])
                ]}
            >
                {scaleField}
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
                <RecipeGallery recipe={recipe} />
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
        </div>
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
            <Section
                title={recipe.name}
                hasBorder={false}
            >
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

/** Who added the Recipe and who last changed it ("Pridal" and "Upravil"), and when. Not printed. */
function AuthorAndEditor({ recipe, testId }: Readonly<{ recipe: RecipeContent; testId: string }>) {
    const { t } = useTranslation();
    return (
        <div className='print:hidden'>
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
        </div>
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
