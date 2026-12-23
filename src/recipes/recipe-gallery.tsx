// The Recipe page's gallery: all Pictures of the Recipe and its Related recipes, each opening full screen.
import { Section } from '@tfilo/tope-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PictureLightbox } from './picture-lightbox';
import { pictureUrl } from './pictures.schema';
import { pageGallery } from './recipe-page';
import type { RecipeDetail } from './recipes.server';

/** The Pictures of `recipe` and its Related recipes in one gallery, or nothing when there are none. */
export function RecipeGallery({ recipe }: Readonly<{ recipe: RecipeDetail }>) {
    const { t } = useTranslation();
    // The Picture shown full screen, or null while the lightbox is closed.
    const [shownPicture, setShownPicture] = useState<number | null>(null);
    // The small Picture clicked to open the lightbox gets focus back when it closes.
    const openedFrom = useRef<HTMLButtonElement | null>(null);
    const pictures = pageGallery(recipe);
    // Each Picture is named after the Recipe it is of, a Related recipe's too.
    const pictureNames = pictures.map(({ recipeName, number }) => t('recipes.detail.picture', { number, name: recipeName }));

    if (pictures.length === 0) {
        return null;
    }
    return (
        <Section
            title={t('recipes.detail.pictures')}
            hasBorder={false}
        >
            <div
                data-testid='recipe-pictures'
                className='grid grid-cols-2 gap-xl tablet:grid-cols-4 print:grid-cols-4'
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
                        className='cursor-zoom-in break-inside-avoid'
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
    );
}
